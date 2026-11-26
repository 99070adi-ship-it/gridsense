import { evaluateAlerts } from "@/lib/alerts/rules";
import { cronJob } from "@/lib/cron";

export const maxDuration = 300;

export const GET = (request: Request) => cronJob(request, evaluateAlerts);
