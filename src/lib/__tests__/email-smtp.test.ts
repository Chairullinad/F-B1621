import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveSmtpConfig } from "../email-smtp.ts";

describe("src/lib/email-smtp.ts", () => {
  it("mengembalikan configured=false jika SMTP_USER atau SMTP_PASS belum diisi", () => {
    const emptyRes = resolveSmtpConfig({});
    assert.equal(emptyRes.configured, false);
    if (!emptyRes.configured) {
      assert.match(emptyRes.reason, /SMTP_USER/i);
    }

    const partialRes = resolveSmtpConfig({ SMTP_USER: "owner@gmail.com" });
    assert.equal(partialRes.configured, false);
  });

  it("memakai default Gmail SMTP (port 465 SSL) jika hanya SMTP_USER & SMTP_PASS yang diisi", () => {
    const res = resolveSmtpConfig({
      SMTP_USER: "outlet1621@gmail.com",
      SMTP_PASS: "abcd efgh ijkl mnop",
    });
    assert.equal(res.configured, true);
    if (res.configured) {
      assert.equal(res.host, "smtp.gmail.com");
      assert.equal(res.port, 465);
      assert.equal(res.secure, true);
      assert.equal(res.user, "outlet1621@gmail.com");
      assert.equal(res.from, "f&b1621 POS <outlet1621@gmail.com>");
    }
  });

  it("mendukung custom SMTP host, port 587 STARTTLS, dan EMAIL_FROM", () => {
    const res = resolveSmtpConfig({
      SMTP_HOST: "smtp.hostinger.com",
      SMTP_PORT: "587",
      SMTP_USER: "report@1621fnb.id",
      SMTP_PASS: "rahasia",
      EMAIL_FROM: "1621 Group <report@1621fnb.id>",
    });
    assert.equal(res.configured, true);
    if (res.configured) {
      assert.equal(res.host, "smtp.hostinger.com");
      assert.equal(res.port, 587);
      assert.equal(res.secure, false);
      assert.equal(res.from, "1621 Group <report@1621fnb.id>");
    }
  });
});
