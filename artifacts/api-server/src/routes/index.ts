import { Router, type IRouter } from "express";
import healthRouter from "./health";
import atelierRouter from "./atelier";

const router: IRouter = Router();

router.use(healthRouter);
router.use(atelierRouter);

export default router;
