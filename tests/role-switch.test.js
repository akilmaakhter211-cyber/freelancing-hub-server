import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET = "role-switch-test-access-secret";
process.env.JWT_REFRESH_SECRET = "role-switch-test-refresh-secret";

const [{ createApp }, { User }, tokenService] = await Promise.all([
  import("../src/app.js"),
  import("../src/modules/auth/user.model.js"),
  import("../src/modules/auth/token.service.js"),
]);

test("authenticated sessions can switch roles in both directions", async () => {
  const user = {
    id: "507f1f77bcf86cd799439011",
    role: "freelancer",
    roles: ["freelancer"],
    preferredRole: "freelancer",
    status: "active",
    refreshTokens: [],
    save: async () => {},
  };
  const firstRefreshToken = tokenService.createRefreshToken(
    user,
    "freelancer"
  );
  const firstRefreshPayload = tokenService.verifyRefreshToken(
    firstRefreshToken
  );
  user.refreshTokens.push({
    tokenHash: tokenService.hashToken(firstRefreshToken),
    expiresAt: new Date(firstRefreshPayload.exp * 1000),
  });

  const originalFindOne = User.findOne;
  User.findOne = () => ({ select: async () => user });

  try {
    const firstResponse = await request(createApp())
      .post("/api/v1/auth/switch-role")
      .set(
        "Authorization",
        `Bearer ${tokenService.createAccessToken(user, "freelancer")}`
      )
      .set("Cookie", `refreshToken=${firstRefreshToken}`)
      .send({ role: "client" });

    assert.equal(firstResponse.status, 200);
    assert.equal(firstResponse.body.data.user.role, "client");
    assert.equal(user.preferredRole, "client");
    assert.deepEqual([...user.roles].sort(), ["client", "freelancer"]);
    assert.equal(
      tokenService.verifyAccessToken(firstResponse.body.data.accessToken).role,
      "client"
    );

    const nextRefreshCookie = firstResponse.headers["set-cookie"][0].split(";")[0];
    const secondResponse = await request(createApp())
      .post("/api/v1/auth/switch-role")
      .set(
        "Authorization",
        `Bearer ${firstResponse.body.data.accessToken}`
      )
      .set("Cookie", nextRefreshCookie)
      .send({ role: "freelancer" });

    assert.equal(secondResponse.status, 200);
    assert.equal(secondResponse.body.data.user.role, "freelancer");
    assert.equal(user.preferredRole, "freelancer");
    assert.equal(
      tokenService.verifyAccessToken(secondResponse.body.data.accessToken).role,
      "freelancer"
    );
  } finally {
    User.findOne = originalFindOne;
  }
});
