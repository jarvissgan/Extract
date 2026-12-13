import { Router } from "express";
import { randomUUID } from "node:crypto";
import { query } from "../db-connections.js";
import { requireSetUpUser } from "./currentUser.js";
import { asyncRoute, parseOr400 } from "./validate.js";
import { plannedPurchaseSchema } from "../shared/schemas.js";

// Planned purchases: what someone means to buy, in which month, and how much comes from savings.
const planRouter = Router();
planRouter.use("/plans", requireSetUpUser);

const PLAN_SELECT = `
  SELECT plan_uuid, name, amount, plan_month, goal_uuid, from_savings, category, note, created_timestamp
  FROM planned_purchase WHERE user_id = ?`;

const findPlan = async (uuid, userId) => (await query(`${PLAN_SELECT} AND plan_uuid = ?`, [userId, uuid]))[0];

// the goal must be the user's own
const goalIsOwn = async (goalUuid, userId) =>
  !goalUuid || (await query("SELECT 1 FROM savings_goal WHERE goal_uuid = ? AND user_id = ?", [goalUuid, userId])).length > 0;

planRouter.get(
  "/plans",
  asyncRoute(async (req, res) => {
    res.json(await query(`${PLAN_SELECT} ORDER BY plan_month, created_timestamp`, [req.currentUser.user_id]));
  })
);

planRouter.post(
  "/plans",
  asyncRoute(async (req, res) => {
    const { user_id } = req.currentUser;
    const body = parseOr400(plannedPurchaseSchema, req.body, res);
    if (!body) return;
    if (!(await goalIsOwn(body.goal_uuid, user_id))) return res.status(400).json({ error: "Savings goal not found." });
    const uuid = randomUUID();
    await query(
      `INSERT INTO planned_purchase (plan_uuid, user_id, name, amount, plan_month, goal_uuid, from_savings, category, note, created_timestamp)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uuid, user_id, body.name, body.amount, body.plan_month, body.goal_uuid, body.from_savings, body.category, body.note, new Date()]
    );
    res.json(await findPlan(uuid, user_id));
  })
);

planRouter.put(
  "/plans/:uuid",
  asyncRoute(async (req, res) => {
    const { user_id } = req.currentUser;
    if (!(await findPlan(req.params.uuid, user_id))) return res.status(404).json({ message: "Plan not found." });
    const body = parseOr400(plannedPurchaseSchema, req.body, res);
    if (!body) return;
    if (!(await goalIsOwn(body.goal_uuid, user_id))) return res.status(400).json({ error: "Savings goal not found." });
    await query(
      `UPDATE planned_purchase SET name = ?, amount = ?, plan_month = ?, goal_uuid = ?, from_savings = ?, category = ?, note = ?,
       updated_timestamp = ? WHERE plan_uuid = ? AND user_id = ?`,
      [body.name, body.amount, body.plan_month, body.goal_uuid, body.from_savings, body.category, body.note, new Date(), req.params.uuid, user_id]
    );
    res.json(await findPlan(req.params.uuid, user_id));
  })
);

planRouter.delete(
  "/plans/:uuid",
  asyncRoute(async (req, res) => {
    const result = await query("DELETE FROM planned_purchase WHERE plan_uuid = ? AND user_id = ?", [
      req.params.uuid,
      req.currentUser.user_id,
    ]);
    if (!result.affectedRows) return res.status(404).json({ message: "Plan not found." });
    res.json({ plan_uuid: req.params.uuid });
  })
);

export default planRouter;
