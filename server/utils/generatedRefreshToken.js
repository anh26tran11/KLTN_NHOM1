import crypto from "crypto";
import jwt from "jsonwebtoken";
import UserModel from "../models/user.model.js";
import { hashToken } from "./validation.js";

const generatedRefreshToken = async (userId) => {
    const token = jwt.sign(
        { id: userId, jti: crypto.randomUUID(), purpose: "refresh" },
        process.env.SECRET_KEY_REFRESH_TOKEN,
        { expiresIn: process.env.REFRESH_TOKEN_TTL || "7d" }
    );

    await UserModel.updateOne(
        { _id: userId },
        { refresh_token: hashToken(token) }
    );

    return token;
};

export default generatedRefreshToken;
