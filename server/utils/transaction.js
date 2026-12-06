import mongoose from "mongoose";

export const DEFAULT_TX_MAX_ATTEMPTS = 4;
const DEFAULT_BASE_DELAY_MS = 30;
const DEFAULT_MAX_DELAY_MS = 500;

export function hasMongoErrorLabel(error, label) {
    if (!error || typeof label !== "string") return false;
    if (typeof error.hasErrorLabel === "function" && error.hasErrorLabel(label)) {
        return true;
    }
    return Array.isArray(error.errorLabels) && error.errorLabels.includes(label);
}

export function isTransientTransactionError(error) {
    if (!error) return false;
    return error.code === 112 || hasMongoErrorLabel(error, "TransientTransactionError");
}

export function isUnknownTransactionCommitResultError(error) {
    return hasMongoErrorLabel(error, "UnknownTransactionCommitResult");
}

function computeBackoffDelayMs(attempt, baseDelayMs, maxDelayMs) {
    const exp = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, Math.max(0, attempt - 1)));
    // Full-ish jitter in [0.5 * exp, 1.0 * exp] avoids thundering-herd retries
    return Math.max(1, Math.round(exp * (0.5 + Math.random() * 0.5)));
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs a MongoDB multi-document transaction with bounded retry + exponential backoff/jitter.
 * - Retries `work(session)` ONLY on TransientTransactionError (including WriteConflict code 112).
 * - Retries ONLY `session.commitTransaction()` on UnknownTransactionCommitResult (never re-runs `work`).
 * - If `work(session)` returns `{ __abortTransaction: true, value }`, aborts cleanly and returns `value`.
 * - Never retries validation/business errors; preserves original error and always ends session.
 */
export async function runTransactionWithRetry(
    work,
    {
        maxAttempts = DEFAULT_TX_MAX_ATTEMPTS,
        baseDelayMs = DEFAULT_BASE_DELAY_MS,
        maxDelayMs = DEFAULT_MAX_DELAY_MS,
        onRetry = null,
    } = {}
) {
    const attemptsCap = Math.max(1, Number(maxAttempts) || DEFAULT_TX_MAX_ATTEMPTS);
    const session = await mongoose.startSession();

    try {
        for (let attempt = 1; attempt <= attemptsCap; attempt++) {
            session.startTransaction();
            try {
                const result = await work(session, attempt);

                if (result && typeof result === "object" && result.__abortTransaction === true) {
                    if (session.inTransaction()) {
                        await session.abortTransaction();
                    }
                    return result.value;
                }

                // Commit loop handles UnknownTransactionCommitResult without re-executing `work`
                for (let commitAttempt = 1; commitAttempt <= attemptsCap; commitAttempt++) {
                    try {
                        await session.commitTransaction();
                        return result;
                    } catch (commitErr) {
                        if (
                            isUnknownTransactionCommitResultError(commitErr) &&
                            commitAttempt < attemptsCap
                        ) {
                            const waitMs = computeBackoffDelayMs(commitAttempt, baseDelayMs, maxDelayMs);
                            if (typeof onRetry === "function") {
                                onRetry({ phase: "commit", attempt: commitAttempt, waitMs, error: commitErr });
                            }
                            await sleep(waitMs);
                            continue;
                        }
                        throw commitErr;
                    }
                }
            } catch (error) {
                if (session.inTransaction()) {
                    await session.abortTransaction().catch(() => {});
                }

                if (
                    !isUnknownTransactionCommitResultError(error) &&
                    isTransientTransactionError(error) &&
                    !session.inTransaction() &&
                    attempt < attemptsCap
                ) {
                    const waitMs = computeBackoffDelayMs(attempt, baseDelayMs, maxDelayMs);
                    if (typeof onRetry === "function") {
                        onRetry({ phase: "transaction", attempt, waitMs, error });
                    }
                    await sleep(waitMs);
                    continue;
                }

                throw error;
            }
        }
    } finally {
        await session.endSession();
    }
}

export function abortTransactionWith(value) {
    return { __abortTransaction: true, value };
}
