import TableModel from "../models/table.model.js";
import TableOrderModel from "../models/tableOrder.model.js";
import { emitTableOrderUpdated, getIO } from "../socket/appSocket.js";
import { getVietnamNowParts } from "./validation.js";

const AUTO_RESET_CANCEL_REASON =
    "Tự động hủy và trả bàn trống khi sang ngày mới do chưa kết thúc đơn";

let lastRolloverDateVN = null;
let inFlightRollover = null;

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
 * Runs at most once per Vietnam calendar day per process unless `force: true`.
 */
export async function resetStaleOccupiedTablesForNewDay({ force = false, now = new Date() } = {}) {
    const { todayStr, startOfDay } = getStartOfVietnamDay(now);

    if (!force && lastRolloverDateVN === todayStr) {
        return { skipped: true, todayStr, cancelledOrders: 0, resetTables: 0 };
    }
    if (!force && inFlightRollover) {
        return inFlightRollover;
    }

    const run = (async () => {
        const staleOrders = await TableOrderModel.find({
            status: { $in: ["active", "ending"] },
            createdAt: { $lt: startOfDay },
        })
            .select("_id tableId")
            .lean();

        const staleTableIds = [];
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
                    if (doc.tableId) staleTableIds.push(doc.tableId);
                    if (hasIO) emitTableOrderUpdated(doc);
                }
            }
        }

        // Protect any table that already started a new active order today
        const todayActiveTableIds = await TableOrderModel.find({
            status: { $in: ["active", "ending"] },
            createdAt: { $gte: startOfDay },
        }).distinct("tableId");

        // Explicitly filter `status: "occupied"` so `maintenance` tables stay untouched
        const tableFilter = {
            status: "occupied",
            ...(todayActiveTableIds.length > 0 ? { _id: { $nin: todayActiveTableIds } } : {}),
            $or: [
                { updatedAt: { $lt: startOfDay } },
                ...(staleTableIds.length > 0 ? [{ _id: { $in: staleTableIds } }] : []),
            ],
        };

        const tableRes = await TableModel.updateMany(tableFilter, {
            $set: { status: "available" },
        });
        const resetTables = tableRes.modifiedCount || 0;

        if (!force) {
            lastRolloverDateVN = todayStr;
        }

        if (cancelledCount > 0 || resetTables > 0) {
            console.log(
                `[TableDailyReset] ${todayStr}: reset ${resetTables} occupied table(s) to available, cancelled ${cancelledCount} stale order(s)`
            );
        }

        return { skipped: false, todayStr, cancelledOrders: cancelledCount, resetTables };
    })();

    if (!force) {
        inFlightRollover = run.finally(() => {
            inFlightRollover = null;
        });
        return inFlightRollover;
    }

    return run;
}

export async function ensureDailyTableReset(req, res, next) {
    try {
        await resetStaleOccupiedTablesForNewDay();
    } catch (err) {
        console.error("[TableDailyReset] Middleware error:", err?.message || err);
    }
    return next();
}

export function scheduleDailyTableReset() {
    let timer = null;
    const arm = () => {
        const delayMs = getNextVietnamMidnightDelayMs();
        timer = setTimeout(async () => {
            try {
                await resetStaleOccupiedTablesForNewDay();
            } catch (err) {
                console.error("[TableDailyReset] Scheduled error:", err?.message || err);
            } finally {
                arm();
            }
        }, delayMs);
        if (typeof timer.unref === "function") timer.unref();
    };
    arm();
    return () => {
        if (timer) clearTimeout(timer);
    };
}
