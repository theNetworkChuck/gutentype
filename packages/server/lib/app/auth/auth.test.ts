import { test } from "node:test";
import { Application } from "@fastr/core";
import { SetCookie } from "@fastr/headers"; // Gutentype
import { accountHeader, signedOutCookie } from "@gutentype/server"; // Gutentype
import { User } from "@keybr/database";
import { PublicId } from "@keybr/publicid";
import { ResultFaker } from "@keybr/result";
import { UserDataFactory } from "@keybr/result-userdata";
import { equal, isFalse, isNull, isTrue, like } from "rich-assert";
import { kMain } from "../module.ts";
import { TestContext } from "../test/context.ts";
import { startApp } from "../test/request.ts";
import { findUser } from "../test/sql.ts";

const context = new TestContext();

test("logout", async () => {
  // Arrange.

  const user = await findUser("user1@keybr.com");

  const request = startApp(context.get(Application, kMain));

  await request.become(user.id!);

  // Act.

  const response = await request.GET("/auth/logout").send();

  // Assert.

  equal(response.status, 302);
  equal(response.headers.get("Location"), "/account");
  isNull(await request.who());
});

// Gutentype
test("a link on another site does not sign out, the person's own ways do", async () => {
  const user = await findUser("user1@keybr.com");
  const request = startApp(context.get(Application, kMain));
  const signedOutBy = async (headers: Record<string, string>) => {
    await request.become(user.id!);
    const get = request.GET("/auth/logout");
    for (const [name, value] of Object.entries(headers)) {
      get.header(name, value);
    }
    const response = await get.send();
    equal(response.status, 302);
    equal(response.headers.get("Location"), "/account");
    return (await request.who()) == null;
  };
  isFalse(await signedOutBy({ "Sec-Fetch-Site": "cross-site" }));
  isFalse(await signedOutBy({ "Sec-Fetch-Site": "same-site" }));
  isFalse(await signedOutBy({ Referer: "https://elsewhere.example/page" }));
  isTrue(await signedOutBy({ "Sec-Fetch-Site": "same-origin" }));
  isTrue(await signedOutBy({ "Sec-Fetch-Site": "none" }));
  isTrue(await signedOutBy({}));
});

// Gutentype
test("the account page is told whose days go only after a session the person provably ended", async () => {
  const user = await findUser("user1@keybr.com");
  const request = startApp(context.get(Application, kMain));
  const told = async (
    headers: Record<string, string>,
    { signedIn = true } = {},
  ) => {
    if (signedIn) await request.become(user.id!);
    const get = request.GET("/auth/logout");
    for (const [name, value] of Object.entries(headers)) {
      get.header(name, value);
    }
    const cookies = SetCookie.getAll((await get.send()).headers);
    return cookies.find(({ name }) => name === signedOutCookie) ?? null;
  };
  const own: Record<string, string>[] = [
    { "Sec-Fetch-Site": "none" },
    { "Sec-Fetch-Site": "same-origin" },
    { Referer: new URL("/account", context.get("canonicalUrl")).href },
  ];
  for (const headers of own) {
    like(await told(headers), {
      value: user.toDetails().id,
      path: "/account",
      maxAge: 60,
      sameSite: "Strict",
      secure: false, // As these tests set it for the session's cookie.
      httpOnly: false,
    });
    isNull(await request.who());
    // The session had ended already.
    isNull(await told(headers, { signedIn: false }));
  }
  const before = process.env.COOKIE_SECURE;
  delete process.env.COOKIE_SECURE;
  try {
    isTrue((await told(own[0]))!.secure);
  } finally {
    process.env.COOKIE_SECURE = before;
  }
  isNull(await told({ "Sec-Fetch-Site": "cross-site" }));
  isNull(await told({ "Sec-Fetch-Site": "same-site" }));
  isNull(await told({ Referer: "https://elsewhere.example/page" }));
  // No proof either way: signed out, as ever, and nothing said about days.
  isNull(await told({}));
  isNull(await request.who());
});

test("patch account", async () => {
  // Arrange.

  const user = await findUser("user1@keybr.com");

  const request = startApp(context.get(Application, kMain));

  await request.become(user.id!);

  {
    // Act.

    const response = await request.PATCH("/_/account").send({
      anonymized: true,
    });

    // Assert.

    equal(response.status, 200);
    like(await response.body.json(), {
      user: {
        id: "55vdtk1",
        anonymized: true,
      },
      publicUser: {
        id: "55vdtk1",
        name: "Zealous Peacock",
        imageUrl: null,
      },
    });
    like((await User.findById(user.id!))!.toJSON(), {
      anonymized: 1,
    });
  }

  {
    // Act.

    const response = await request.PATCH("/_/account").send({
      anonymized: false,
    });

    // Assert.

    equal(response.status, 200);
    like(await response.body.json(), {
      user: {
        id: "55vdtk1",
        anonymized: false,
      },
      publicUser: {
        id: "55vdtk1",
        name: "externalName1",
        imageUrl: "imageUrl1",
      },
    });
    like((await User.findById(user.id!))!.toJSON(), {
      anonymized: 0,
    });
  }
});

test("delete account", async () => {
  // Arrange.

  const factory = context.get(UserDataFactory);
  const user = await findUser("user1@keybr.com");
  const userData = factory.load(new PublicId(user.id!));
  const faker = new ResultFaker();
  await userData.append([faker.nextResult()]);

  const request = startApp(context.get(Application, kMain));

  await request.become(user.id!);

  // Act.

  const response = await request
    .DELETE("/_/account")
    .header(accountHeader, user.toDetails().id) // Gutentype: the page names its account.
    .send();

  // Assert.

  equal(response.status, 204);
  isNull(await request.who());
  isNull(await User.findById(user.id!));
  isFalse(await userData.exists()); // Gutentype: deleting an account also deletes its stats file (ISC-24).
});
