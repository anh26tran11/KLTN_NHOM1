import TableModel from "../models/table.model.js";
import TableOrderModel from "../models/tableOrder.model.js";
import { emitTableOrderUpdated, getIO } from "../socket/appSocket.js";
import { getVietnamNowParts } from "./validation.js";

const AUTO_RESET_CANCEL_REASON =
    "Tự động hủy và trả bàn trống khi sang ngày mới do chưa kết thúc đơn";

const DEFAULT_RETRY_DELAY_MS = 5 * 60 * 1000; // 5 minutes
const DEFAULT_MAX_RETRIES = 12; // 60-minute grace catch-up window after midnight failure

let lastRolloverDateVN = null;
let inFlightRollover = null;
let inFlightDateVN = null;

export function resetDailyRolloverState() {
    lastRolloverDateVN = null;
    inFlightRollover = null;
    inFlightDateVN = null;
}

export function getStartOfVietnamDay(date = new Date()) {
    const { todayStr } = getVietnamNowParts(date);
    return {
        todayStr,
        startOfDay: new Date(`${todayStr}T00:00:00.000+07:00`),
    };
}

export function getNextVietnamMidnightDelayMs(now = new Date()) {
    const { startOfDay } = getStartOfVietnamDay(now);
    const nextMidnightMs = startOfDay.getTime() + 24 * 60 * 60 * 1000 + 2000; // 00:00:02 +07:00
    return Math.max(1000, nextMidnightMs - now.getTime());
}

/**
 * At/after 00:00 Vietnam time (UTC+7), cancels unfinished table orders opened on
 * previous days and frees `occupied` tables back to `available`.
 * Tables in `maintenance` (and today's active `occupied` tables) are never touched.
 * Idempotent across retries and process restarts; runs at most once per Vietnam
 * calendar day per process unless `force: true`.
 */
export async function resetStaleOccupiedTablesForNewDay({
    force = false,
    now = new Date(),
    logWhenEmpty = false,
} = {}) {
    const { todayStr, startOfDay } = getStartOfVietnamDay(now);

    if (!force && lastRolloverDateVN === todayStr) {
        return { skipped: true, todayStr, cancelledOrders: 0, resetTables: 0 };
    }

    if (inFlightRollover) {
        if (!force && inFlightDateVN === todayStr) {
            return inFlightRollover;
        }
        // Serialize overlapping forced or cross-day rollovers so DB updates never interleave
        await inFlightRollover.catch(() => {});
        if (!force && lastRolloverDateVN === todayStr) {
            return { skipped: true, todayStr, cancelledOrders: 0, resetTables: 0 };
        }
    }

    let finished = false;
    let runPromise = null;

    const execute = async () => {
        try {
            const staleOrders = await TableOrderModel.find({
                status: { $in: ["active", "ending"] },
                createdAt: { $lt: startOfDay },
            })
                .select("_id tableId tableNumber")
                .lean();

            const staleTableIdMap = new Map();
            const staleTableNumberSet = new Set();
            let cancelledCount = 0;

            if (staleOrders.length > 0) {
                const staleOrderIds = staleOrders.map((o) => o._id);
                const orderRes = await TableOrderModel.updateMany(
                    {
                        _id: { $in: staleOrderIds },
                        status: { $in: ["active", "ending"] },
                        createdAt: { $lt: startOfDay },
                    },
                    {
                        $set: {
                            status: "cancelled",
                            cancelledBy: null,
                            cancelledAt: now,
                            cancelReason: AUTO_RESET_CANCEL_REASON,
                        },
                    }
                );
                cancelledCount = orderRes.modifiedCount || 0;

                if (cancelledCount > 0) {
                    const cancelledDocs = await TableOrderModel.find({
                        _id: { $in: staleOrderIds },
                        status: "cancelled",
                        cancelledAt: now,
                    }).lean();
                    const hasIO = Boolean(getIO());
                    for (const doc of cancelledDocs) {
                        if (doc.tableId) staleTableIdMap.set(String(doc.tableId), doc.tableId);
                        if (typeof doc.tableNumber === "string" && doc.tableNumber.trim()) {
                            staleTableNumberSet.add(doc.tableNumber.trim());
                        }
                        if (hasIO) {
                            try {
                                emitTableOrderUpdated(doc);
                            } catch (emitErr) {
                                console.error(
                                    "[TableDailyReset] Socket emit error:",
                                    emitErr?.message || emitErr
                                );
                            }
                        }
                    }
                }
            }

            // Crash-resume safety: include tables from orders auto-cancelled today before an earlier crash/restart
            const autoCancelledToday = await TableOrderModel.find({
                status: "cancelled",
                cancelReason: AUTO_RESET_CANCEL_REASON,
                cancelledAt: { $gte: startOfDay },
            })
                .select("tableId tableNumber")
                .lean();
            for (const doc of autoCancelledToday) {
                if (doc.tableId) staleTableIdMap.set(String(doc.tableId), doc.tableId);
                if (typeof doc.tableNumber === "string" && doc.tableNumber.trim()) {
                    staleTableNumberSet.add(doc.tableNumber.trim());
                }
            }

            // Protect any table that already started a new active order today (by tableId OR tableNumber)
            const todayActiveOrders = await TableOrderModel.find({
                status: { $in: ["active", "ending"] },
                createdAt: { $gte: startOfDay },
            })
                .select("tableId tableNumber")
                .lean();

            const todayActiveTableIdMap = new Map();
            const todayActiveTableNumberSet = new Set();
            for (const ord of todayActiveOrders) {
                if (ord.tableId) todayActiveTableIdMap.set(String(ord.tableId), ord.tableId);
                if (typeof ord.tableNumber === "string" && ord.tableNumber.trim()) {
                    todayActiveTableNumberSet.add(ord.tableNumber.trim());
                }
            }

            const todayActiveTableIds = [...todayActiveTableIdMap.values()];
            const todayActiveTableNumbers = [...todayActiveTableNumberSet];
            const staleTableIds = [...staleTableIdMap.values()];
            const staleTableNumbers = [...staleTableNumberSet];

            const staleMatchClauses = [{ updatedAt: { $lt: startOfDay } }];
            if (staleTableIds.length > 0) {
                staleMatchClauses.push({ _id: { $in: staleTableIds } });
            }
            if (staleTableNumbers.length > 0) {
                staleMatchClauses.push({ tableNumber: { $in: staleTableNumbers } });
            }

            // Explicitly filter `status: "occupied"` so `maintenance` & `available` tables stay untouched
            const tableFilter = {
                status: "occupied",
                ...(todayActiveTableIds.length > 0 ? { _id: { $nin: todayActiveTableIds } } : {}),
                ...(todayActiveTableNumbers.length > 0
                    ? { tableNumber: { $nin: todayActiveTableNumbers } }
                    : {}),
                $or: staleMatchClauses,
            };

            const tableRes = await TableModel.updateMany(tableFilter, {
                $set: { status: "available" },
            });
            const resetTables = tableRes.modifiedCount || 0;

            if (!force) {
                lastRolloverDateVN = todayStr;
            }

            if (cancelledCount > 0 || resetTables > 0 || logWhenEmpty) {
                console.log(
                    `[TableDailyReset] ${todayStr} (UTC+7): reset ${resetTables} occupied table(s) to available, cancelled ${cancelledCount} stale order(s)`
                );
            }

            return { skipped: false, todayStr, cancelledOrders: cancelledCount, resetTables };
        } finally {
            finished = true;
            if (runPromise && inFlightRollover === runPromise) {
                inFlightRollover = null;
                inFlightDateVN = null;
            }
        }
    };

    runPromise = execute();
    if (!finished) {
        inFlightRollover = runPromise;
        inFlightDateVN = todayStr;
    }
    return runPromise;
}

export async function ensureDailyTableReset(req, res, next) {
    try {
        await resetStaleOccupiedTablesForNewDay();
    } catch (err) {
        console.error("[TableDailyReset] Middleware error:", err?.message || err);
    }
    return next();
}

export function scheduleDailyTableReset({
    retryDelayMs = DEFAULT_RETRY_DELAY_MS,
    maxRetries = DEFAULT_MAX_RETRIES,
    initialRetryIfNeeded = false,
} = {}) {
    let timer = null;
    let stopped = false;
    let retryCount = 0;

    const arm = (overrideDelayMs = null, expectedDateVN = null) => {
        if (stopped) return;
        const now = new Date();
        const delayMs =
            typeof overrideDelayMs === "number"
                ? Math.max(50, overrideDelayMs)
                : getNextVietnamMidnightDelayMs(now);
        const targetDateVN =
            expectedDateVN ||
            getStartOfVietnamDay(new Date(now.getTime() + delayMs)).todayStr;

        timer = setTimeout(async () => {
            if (stopped) return;
            try {
                const result = await resetStaleOccupiedTablesForNewDay({ logWhenEmpty: true });
                // Guard against timer firing a few ms before 00:00:00+07:00
                if (result?.skipped && result.todayStr !== targetDateVN) {
                    arm(Math.min(5000, getNextVietnamMidnightDelayMs()), targetDateVN);
                    return;
                }
                retryCount = 0;
                arm();
            } catch (err) {
                retryCount += 1;
                console.error(
                    `[TableDailyReset] Scheduled error (attempt ${retryCount}/${maxRetries + 1}):`,
                    err?.message || err
                );
                if (retryCount <= maxRetries) {
                    arm(retryDelayMs, targetDateVN);
                } else {
                    retryCount = 0;
                    arm();
                }
            }
        }, delayMs);
        if (typeof timer.unref === "function") timer.unref();
    };

    if (initialRetryIfNeeded) {
        arm(retryDelayMs, getStartOfVietnamDay().todayStr);
    } else {
        arm();
    }

    return () => {
        stopped = true;
        if (timer) {
            clearTimeout(timer);
            timer = null;
        }
    };
}
