import crypto from "crypto";
import dotenv from "dotenv";

dotenv.config();

const secret = process.env.NOWPAYMENTS_IPN_SECRET;

if (!secret) {
  throw new Error("NOWPAYMENTS_IPN_SECRET missing in .env");
}

const payload = {
  invoice_id: "4343127119",
  payment_id: "987654321",
  payment_status: "finished",
  pay_amount: 59,
  pay_currency: "aud",
  order_id: "WB_5d41090d-b2e5-4acf-860e-03d3c0a3b082",
  purchase_id: "987654321",
  price_amount: 59,
  price_currency: "AUD",
};

function sortObject(obj) {
  if (Array.isArray(obj)) {
    return obj.map(sortObject);
  }

  if (obj !== null && typeof obj === "object") {
    return Object.keys(obj)
      .sort()
      .reduce((result, key) => {
        result[key] = sortObject(obj[key]);
        return result;
      }, {});
  }

  return obj;
}

const sortedPayload = JSON.stringify(sortObject(payload));

const signature = crypto
  .createHmac("sha512", secret.trim())
  .update(sortedPayload)
  .digest("hex");

console.log("\nNOWPAYMENTS SIGNATURE:\n");
console.log(signature);
