import test from "node:test";
import assert from "node:assert/strict";
import { attachMongoSocketAdapter } from "./appSocket.js";

test("attachMongoSocketAdapter skips standalone MongoDB without replacing adapter", async () => {
    let adapterCalled = false;
    const fakeIo = { adapter: () => { adapterCalled = true; } };
    const fakeConn = {
        db: { createCollection: async () => { throw new Error("should not create"); } },
        getClient: () => ({ topology: { description: { type: "Single" } } }),
    };

    const res = await attachMongoSocketAdapter(fakeIo, fakeConn);
    assert.equal(res.attached, false);
    assert.equal(res.reason, "standalone");
    assert.equal(adapterCalled, false);
});

test("attachMongoSocketAdapter reuses existing collection on code 48 and attaches adapter", async () => {
    let attachedFn = null;
    const fakeCollection = { name: "socket.io-adapter-events" };
    const fakeIo = { adapter: (fn) => { attachedFn = fn; } };
    const fakeConn = {
        db: {
            createCollection: async () => {
                const err = new Error("collection already exists");
                err.code = 48;
                throw err;
            },
            collection: (name) => {
                assert.equal(name, "socket.io-adapter-events");
                return fakeCollection;
            },
        },
        getClient: () => ({ topology: { description: { type: "ReplicaSetWithPrimary" } } }),
    };

    const res = await attachMongoSocketAdapter(fakeIo, fakeConn);
    assert.equal(res.attached, true);
    assert.equal(typeof attachedFn, "function");
});

test("attachMongoSocketAdapter falls back safely on unexpected DB error", async () => {
    const fakeIo = { adapter: () => {} };
    const fakeConn = {
        db: {
            createCollection: async () => {
                throw new Error("network error");
            },
        },
        getClient: () => ({ topology: { description: { type: "ReplicaSetWithPrimary" } } }),
    };

    const res = await attachMongoSocketAdapter(fakeIo, fakeConn);
    assert.equal(res.attached, false);
    assert.equal(res.reason, "error");
});
