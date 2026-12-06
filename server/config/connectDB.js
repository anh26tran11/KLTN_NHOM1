import mongoose from "mongoose";
import dotenv from 'dotenv';
import dns from 'dns';
dotenv.config();

try {
    // Attempt to set public DNS servers for resolving SRV records on networks with strict DNS
    dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch {
    // Ignore in restricted environments
}

const getFallbackUri = (srvUri) => {
    if (process.env.MONGODB_FALLBACK_URL) {
        return process.env.MONGODB_FALLBACK_URL;
    }
    return srvUri;
};

let connectionPromise = null;
let listenersRegistered = false;

function buildMongoConnectOptions(isVercel) {
    const parsedMaxPool = Number(process.env.MONGODB_MAX_POOL_SIZE);
    const defaultMaxPool = isVercel ? 8 : 20;
    // Bounded to protect EC2 t3.micro RAM and MongoDB Atlas M0 (500 max connections)
    const maxPoolSize =
        Number.isInteger(parsedMaxPool) && parsedMaxPool >= 1 && parsedMaxPool <= 50
            ? parsedMaxPool
            : defaultMaxPool;

    return {
        maxPoolSize,
        minPoolSize: isVercel ? 0 : Math.min(2, maxPoolSize),
        serverSelectionTimeoutMS: 5_000,
        connectTimeoutMS: 10_000,
        socketTimeoutMS: 20_000,
        waitQueueTimeoutMS: 10_000,
        maxIdleTimeMS: 60_000,
    };
}

function registerConnectionListeners() {
    if (listenersRegistered) return;
    listenersRegistered = true;

    mongoose.connection.on("disconnected", () => {
        console.warn("⚠️ [MongoDB] Connection lost (disconnected)");
    });
    mongoose.connection.on("reconnected", () => {
        console.log("✅ [MongoDB] Connection restored (reconnected)");
    });
    mongoose.connection.on("error", (err) => {
        console.error("❌ [MongoDB] Connection error:", err?.message || err);
    });
}

async function connectDB() {
    if (mongoose.connection.readyState === 1) {
        return mongoose.connection;
    }
    if (connectionPromise) {
        return connectionPromise;
    }
    if (!process.env.MONGODB_URL) {
        throw new Error(
            "Vui lòng cung cấp MONGODB_URL trong tệp .env"
        );
    }

    const isVercel = process.env.VERCEL === "1";
    const allowLocalFallback = !isVercel && process.env.NODE_ENV !== "production";
    const connectOptions = buildMongoConnectOptions(isVercel);
    registerConnectionListeners();

    connectionPromise = (async () => {
        try {
            await mongoose.connect(process.env.MONGODB_URL, connectOptions);
        } catch (connErr) {
            console.warn("⚠️ MONGODB_URL connection failed:", connErr.message);
            const fallbackUri = getFallbackUri(process.env.MONGODB_URL);
            if (fallbackUri !== process.env.MONGODB_URL) {
                try {
                    console.log("Attempting fallback URI connection...");
                    await mongoose.connect(fallbackUri, connectOptions);
                } catch (atlasErr) {
                    console.warn("⚠️ Fallback Atlas URI failed:", atlasErr.message);
                    if (!allowLocalFallback) throw atlasErr;
                    console.log("Attempting fallback to local MongoDB (127.0.0.1:27017)...");
                    await mongoose.connect("mongodb://127.0.0.1:27017/RestoHub", connectOptions);
                    console.log("✅ Connected to local MongoDB fallback");
                }
            } else {
                if (!allowLocalFallback) throw connErr;
                try {
                    console.log("Attempting fallback to local MongoDB (127.0.0.1:27017)...");
                    await mongoose.connect("mongodb://127.0.0.1:27017/RestoHub", connectOptions);
                    console.log("✅ Connected to local MongoDB fallback");
                } catch {
                    throw connErr;
                }
            }
        }
        return mongoose.connection;
    })()
        .catch((error) => {
            console.error("MongoDB connect error", error);
            throw error;
        })
        .finally(() => {
            connectionPromise = null;
        });

    return connectionPromise;
}

export { buildMongoConnectOptions };
export default connectDB