import test from "node:test";
import assert from "node:assert/strict";
import {
    getChatApiKeys,
    isInvalidApiKeyError,
    runGeminiWithKeyFallback,
} from "./chat.controller.js";

test("getChatApiKeys prioritizes GEMINI_CHAT_API_KEY, deduplicates, and falls back to GEMINI_API_KEY", () => {
    assert.deepEqual(
        getChatApiKeys({ GEMINI_CHAT_API_KEY: " key-chat ", GEMINI_API_KEY: "key-default" }),
        [
            { label: "chat", apiKey: "key-chat" },
            { label: "default", apiKey: "key-default" },
        ]
    );

    assert.deepEqual(
        getChatApiKeys({ GEMINI_CHAT_API_KEY: "same-key", GEMINI_API_KEY: " same-key " }),
        [{ label: "chat", apiKey: "same-key" }]
    );

    assert.deepEqual(
        getChatApiKeys({ GEMINI_CHAT_API_KEY: "   ", GEMINI_API_KEY: "key-default" }),
        [{ label: "default", apiKey: "key-default" }]
    );

    assert.deepEqual(getChatApiKeys({}), []);
});

test("runGeminiWithKeyFallback throws AI_NOT_CONFIGURED when no keys are configured", async () => {
    await assert.rejects(
        () => runGeminiWithKeyFallback(async () => "ok", { apiKeys: [], models: ["m1"] }),
        (err) => err.code === "AI_NOT_CONFIGURED" && err.status === 503
    );
});

test("runGeminiWithKeyFallback fails over to default key on 429 before stepping down models", async () => {
    const calls = [];
    const apiKeys = [
        { label: "chat", apiKey: "k1" },
        { label: "default", apiKey: "k2" },
    ];

    const result = await runGeminiWithKeyFallback(
        async ({ modelName, keyEntry }) => {
            calls.push(`${modelName}:${keyEntry.label}`);
            if (keyEntry.label === "chat") {
                const err = new Error("429 Too Many Requests");
                err.status = 429;
                throw err;
            }
            return { modelName, key: keyEntry.label };
        },
        { apiKeys, models: ["m1", "m2"] }
    );

    assert.deepEqual(calls, ["m1:chat", "m1:default"]);
    assert.deepEqual(result, { modelName: "m1", key: "default" });
});

test("runGeminiWithKeyFallback disables invalid key after auth error and skips 404 model across keys", async () => {
    const calls = [];
    const apiKeys = [
        { label: "chat", apiKey: "bad-key" },
        { label: "default", apiKey: "good-key" },
    ];

    const result = await runGeminiWithKeyFallback(
        async ({ modelName, keyEntry }) => {
            calls.push(`${modelName}:${keyEntry.label}`);
            if (keyEntry.apiKey === "bad-key") {
                const err = new Error("API_KEY_INVALID");
                err.status = 403;
                throw err;
            }
            if (modelName === "m1") {
                const err = new Error("404 model not found");
                err.status = 404;
                throw err;
            }
            return `${modelName}:${keyEntry.label}`;
        },
        { apiKeys, models: ["m1", "m2"] }
    );

    // bad-key fails auth on m1 -> skipped on m2; m1 404 moves to m2 with good-key only
    assert.deepEqual(calls, ["m1:chat", "m1:default", "m2:default"]);
    assert.equal(result, "m2:default");
    assert.equal(isInvalidApiKeyError(new Error("API key not valid")), true);
});

test("runGeminiWithKeyFallback breaks out of inner key loop on 404 without retrying other keys", async () => {
    const calls = [];
    const apiKeys = [
        { label: "chat", apiKey: "k1" },
        { label: "default", apiKey: "k2" },
    ];

    const result = await runGeminiWithKeyFallback(
        async ({ modelName, keyEntry }) => {
            calls.push(`${modelName}:${keyEntry.label}`);
            if (modelName === "m1") {
                const err = new Error("Model no longer available");
                err.status = 404;
                throw err;
            }
            return `${modelName}:${keyEntry.label}`;
        },
        { apiKeys, models: ["m1", "m2"] }
    );

    assert.deepEqual(calls, ["m1:chat", "m2:chat"]);
    assert.equal(result, "m2:chat");
});

test("runGeminiWithKeyFallback rethrows non-retryable errors immediately", async () => {
    const calls = [];
    await assert.rejects(
        () =>
            runGeminiWithKeyFallback(
                async ({ modelName, keyEntry }) => {
                    calls.push(`${modelName}:${keyEntry.label}`);
                    const err = new Error("Invalid argument");
                    err.status = 400;
                    throw err;
                },
                {
                    apiKeys: [
                        { label: "chat", apiKey: "k1" },
                        { label: "default", apiKey: "k2" },
                    ],
                    models: ["m1", "m2"],
                }
            ),
        /Invalid argument/
    );
    assert.deepEqual(calls, ["m1:chat"]);
});
