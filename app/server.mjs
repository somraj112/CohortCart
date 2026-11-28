import { createServer } from "node:http";
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { checkoutFlows, readCheckout, renderCheckout, shippingCost, shopperProfiles } from "./checkout.mjs";
import { evaluateCheckout, freeShipping } from "./flagsmith.mjs";

const assets = new Map([
  ["/checkout.css", { type: "text/css; charset=utf-8", data: await readFile(new URL("./public/checkout.css", import.meta.url)) }],
  ["/market-tote.jpg", { type: "image/jpeg", data: await readFile(new URL("./public/market-tote.jpg", import.meta.url)) }],
]);
const formLimit = 8 * 1024;

async function readForm(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > formLimit) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

function sendCheckout(res, status, state) {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8" }).end(renderCheckout(state));
}

export function checkoutServer(resolveOffer = freeShipping, {
  mode = process.env.CHECKOUT_MODE || "preview",
  key = process.env.FLAGSMITH_ENVIRONMENT_KEY,
  apiUrl = process.env.FLAGSMITH_SDK_API_URL,
  request = fetch,
} = {}) {
  const live = mode === "flagsmith";
  if (!["preview", "flagsmith"].includes(mode)) throw new Error("CHECKOUT_MODE must be preview or flagsmith.");
  if (live && !key?.trim()) throw new Error("Set FLAGSMITH_ENVIRONMENT_KEY to run the Flagsmith checkout.");
  const signingKey = randomBytes(32);
  const signAssignment = (identifier, flow) =>
    `${flow}.${createHmac("sha256", signingKey).update(`${identifier}:${flow}`).digest("base64url")}`;

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const asset = assets.get(url.pathname);
      if (asset && ["GET", "HEAD"].includes(req.method)) {
        res.writeHead(200, { "Content-Type": asset.type, "Content-Length": asset.data.length })
          .end(req.method === "GET" ? asset.data : undefined);
        return;
      }
      if (!["/", "/checkout"].includes(url.pathname)) {
        res.writeHead(404).end("Page not found");
        return;
      }
      if (!["GET", "POST"].includes(req.method)) {
        res.writeHead(405, { Allow: "GET, POST" }).end();
        return;
      }

      let flow = live ? "two_step" : url.searchParams.get("flow") ?? "two_step";
      if (!checkoutFlows.includes(flow)) {
        res.writeHead(400).end("Choose the two_step or one_page checkout.");
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      const profile = live ? url.searchParams.get("shopper") ?? "guest" : null;
      if (live && !Object.hasOwn(shopperProfiles, profile)) {
        res.writeHead(400).end("Choose a demo shopper profile.");
        return;
      }
      const previousId = req.headers.cookie?.match(/(?:^|;\s*)shopper=([a-f0-9-]{36})(?:;|$)/)?.[1];
      const newShopper = live && req.method === "GET" && url.searchParams.get("new") === "1";
      const shopperId = newShopper ? randomUUID() : previousId ?? randomUUID();
      if (shopperId !== previousId) res.setHeader("Set-Cookie", `shopper=${shopperId}; Path=/; HttpOnly; SameSite=Lax`);
      if (newShopper) {
        res.writeHead(303, { Location: `/checkout?shopper=${profile}` }).end();
        return;
      }
      const identifier = live ? `${profile}-${shopperId}` : shopperId;
      const getFlags = () => evaluateCheckout(identifier, shopperProfiles[profile].traits, { key, apiUrl, request });

      if (req.method === "GET") {
        if (live) {
          const { flow, free, usingFallback } = await getFlags();
          sendCheckout(res, 200, {
            flow, free, shopper: { profile, usingFallback, assignment: signAssignment(identifier, flow) },
          });
        } else {
          sendCheckout(res, 200, { flow, free: await resolveOffer(identifier) });
        }
        return;
      }

      const contentType = req.headers["content-type"]?.split(";")[0].trim().toLowerCase();
      if (contentType !== "application/x-www-form-urlencoded") {
        res.writeHead(415).end("Submit the checkout form using URL-encoded fields.");
        return;
      }
      const form = await readForm(req);
      if (!form) {
        res.writeHead(413).end("Checkout form is too large.");
        return;
      }
      let shopper;
      if (live) {
        // Keep the layout assigned when the form opened, even if the flag changes before submit.
        const assignment = form.get("assignment") ?? "";
        const [assignedFlow] = assignment.split(".", 1);
        const actual = Buffer.from(assignment);
        const expected = Buffer.from(signAssignment(identifier, assignedFlow));
        if (!checkoutFlows.includes(assignedFlow) || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
          res.writeHead(409, { "Content-Type": "text/html; charset=utf-8" }).end(
            `<p>Your checkout session has expired. <a href="/checkout?shopper=${profile}">Start checkout again</a>.</p>`,
          );
          return;
        }
        flow = assignedFlow;
        shopper = { profile, assignment };
      }
      const action = form.get("action");
      const actions = flow === "two_step" ? ["review", "edit", "order"] : ["order"];
      if (!actions.includes(action)) {
        res.writeHead(400).end("Invalid checkout action.");
        return;
      }

      const { address, delivery, errors } = readCheckout(form);
      const free = live ? (await getFlags()).free : await resolveOffer(identifier);
      const state = { flow, free, address, delivery, errors, shopper };
      if (action === "edit") {
        sendCheckout(res, 200, state);
      } else if (Object.keys(errors).length) {
        sendCheckout(res, 422, state);
      } else if (action === "review") {
        sendCheckout(res, 200, { ...state, stage: "review" });
      } else if (form.get(`${delivery}_quote`) !== String(shippingCost(delivery, free))) {
        sendCheckout(res, 409, {
          ...state,
          stage: flow === "two_step" ? "review" : "address",
          notice: "Your delivery price changed. Check the updated total before placing your order.",
        });
      } else {
        sendCheckout(res, 200, { ...state, stage: "confirmed" });
      }
    } catch (error) {
      if (res.destroyed) return;
      if (error.code === "ERR_INVALID_URL") {
        res.writeHead(400).end("Invalid request URL.");
        return;
      }
      console.error("Checkout request failed", error);
      res.writeHead(500).end("Checkout is temporarily unavailable. Try again.");
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 3000);
  checkoutServer().listen(port, "127.0.0.1", () => console.log(`CohortCart at http://127.0.0.1:${port}/checkout`));
}
