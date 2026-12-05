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

if (!process.env.MONGODB_URL) {
    throw new Error(
        "Vui lòng cung cấp MONGODB_URL trong tệp .env"
    )
}

const getFallbackUri = (srvUri) => {
    if (process.env.MONGODB_FALLBACK_URL) {
        return process.env.MONGODB_FALLBACK_URL;
    }
    return srvUri;
};

async function connectDB() {
    try {
        try {
            await mongoose.connect(process.env.MONGODB_URL);
        } catch (connErr) {
            console.warn("⚠️ MONGODB_URL connection failed:", connErr.message);
            console.log("Trying fallback connection string...");
            const fallbackUri = getFallbackUri(process.env.MONGODB_URL);
            if (fallbackUri !== process.env.MONGODB_URL) {
                try {
                    console.log("Attempting fallback URI connection...");
                    await mongoose.connect(fallbackUri);
                } catch (atlasErr) {
                    console.warn("⚠️ Fallback Atlas URI failed:", atlasErr.message);
                    console.log("Attempting fallback to local MongoDB (127.0.0.1:27017)...");
                    await mongoose.connect("mongodb://127.0.0.1:27017/RestoHub");
                    console.log("✅ Connected to local MongoDB fallback");
                }
            } else {
                try {
                    console.log("Attempting fallback to local MongoDB (127.0.0.1:27017)...");
                    await mongoose.connect("mongodb://127.0.0.1:27017/RestoHub");
                    console.log("✅ Connected to local MongoDB fallback");
                } catch {
                    throw connErr;
                }
            }
        }
    } catch (error) {
        console.log("MongoDB connect error", error)
        process.exit(1);
    }
}

export default connectDB