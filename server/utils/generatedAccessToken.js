import jwt from "jsonwebtoken";
import UserModel from "../models/user.model.js";

const generatedAccessToken = async (userId, knownTokenVersion = undefined) => {
    let tokenVersion = knownTokenVersion;
    if (tokenVersion === undefined) {
        const user = await UserModel.findById(userId).select("tokenVersion").lean();
        tokenVersion = user?.tokenVersion || 0;
    }

    return jwt.sign(
        { id: userId, tokenVersion, purpose: "access" },
        process.env.SECRET_KEY_ACCESS_TOKEN,
        { expiresIn: process.env.ACCESS_TOKEN_TTL || "1h" }
    );
};

export default generatedAccessToken;
