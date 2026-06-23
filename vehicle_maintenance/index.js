import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, ".env") });

import { scheduleDepotTasks } from "./scheduler.js";
import { Log, setAuthBearer } from "../logging_middleware/logger.js";

const AUTH_TOKEN =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJNYXBDbGFpbXMiOnsiYXVkIjoiaHR0cDovLzIwLjI0NC41Ni4xNDQvZXZhbHVhdGlvbi1zZXJ2aWNlIiwiZW1haWwiOiJrYWxsZXBhbGxpc2F0eWFkYXR0YS4yMy5jc2VAYW5pdHMuZWR1LmluIiwiZXhwIjoxNzgyMTk5MzU3LCJpYXQiOjE3ODIxOTg0NTcsImlzcyI6IkFmZm9yZCBNZWRpY2FsIFRlY2hub2xvZ2llcyBQcml2YXRlIExpbWl0ZWQiLCJqdGkiOiJiYTg2YjhiOC01M2Y4LTQ0NDItOGIwYi1iY2RmZWJiMDg2OWEiLCJsb2NhbGUiOiJlbi1JTiIsIm5hbWUiOiJzYXR5YSBkYXR0YSIsInN1YiI6IjNmY2RkZDk0LTQxODgtNDRhZS1iZGYyLWJmMDlmZWNjNDk2MiJ9LCJlbWFpbCI6ImthbGxlcGFsbGlzYXR5YWRhdHRhLjIzLmNzZUBhbml0cy5lZHUuaW4iLCJuYW1lIjoic2F0eWEgZGF0dGEiLCJyb2xsTm8iOiJhMjMxMjY1MTAyNzMiLCJhY2Nlc3NDb2RlIjoiTVRxeGFyIiwiY2xpZW50SUQiOiIzZmNkZGQ5NC00MTg4LTQ0YWUtYmRmMi1iZjA5ZmVjYzQ5NjIiLCJjbGllbnRTZWNyZXQiOiJWeXRqdXJ6dGRDYmNRSFZDIn0.u-m9-tf-_Y-N4RHWZu5UIuvRtGt0IdQ0jHGPwQQv6vQ";

setAuthBearer(AUTH_TOKEN);

const BASE = "http://4.224.186.213/evaluation-service";
const DEPOTS_URL = `${BASE}/depots`;
const VEHICLES_URL = `${BASE}/vehicles`;

async function fetchJson(url) {
  try {
    const headers = { "Content-Type": "application/json" };
    if (AUTH_TOKEN) {
      headers["Authorization"] = `Bearer ${AUTH_TOKEN}`;
    }

    const res = await fetch(url, { method: "GET", headers });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      await Log(
        "backend",
        "error",
        "service",
        `Fetch ${url} failed: ${res.status} ${txt}`,
      );
      throw new Error(`Fetch ${url} failed: ${res.status}`);
    }
    return await res.json();
  } catch (err) {
    await Log(
      "backend",
      "error",
      "service",
      `Fetch ${url} error: ${String(err)}`,
    );
    throw err;
  }
}

/*
  runScheduler:
   - fetch depots and vehicles
   - group vehicles by depot (robust key detection)
   - run 0/1 knapsack per depot with depot.MechanicHours (or related keys)
   - returns { depotId: { capacity, selected: [vehicle], totalImpact, totalDuration } }
*/
export async function runScheduler() {
  const depotsResp = await fetchJson(DEPOTS_URL);
  const vehiclesResp = await fetchJson(VEHICLES_URL);

  const depots = Array.isArray(depotsResp.depots)
    ? depotsResp.depots
    : depotsResp;
  const vehicles = Array.isArray(vehiclesResp.vehicles)
    ? vehiclesResp.vehicles
    : vehiclesResp;

  // group vehicles by depot id (try many key names)
  const getDepotIdFromVehicle = (v) =>
    v.DepotID ??
    v.depotId ??
    v.depot_id ??
    v.depot ??
    v.Depot ??
    v.DepotId ??
    null;

  const depotMap = new Map();
  for (const d of depots) {
    const id = d.ID ?? d.id ?? d.DepotID ?? d.DepotId ?? d.depotId ?? null;
    depotMap.set(id, { depot: d, vehicles: [] });
  }

  // assign vehicles to matching depot; if no depot keys found, put into 'null' group
  for (const v of vehicles) {
    const did = getDepotIdFromVehicle(v);
    if (depotMap.has(did)) depotMap.get(did).vehicles.push(v);
    else {
      // fallback: attempt to match on numeric/ string equality
      let matched = false;
      for (const [key, entry] of depotMap) {
        if (key == did) {
          entry.vehicles.push(v);
          matched = true;
          break;
        }
      }
      if (!matched) {
        if (!depotMap.has(null))
          depotMap.set(null, { depot: null, vehicles: [] });
        depotMap.get(null).vehicles.push(v);
      }
    }
  }

  const result = {};

  for (const [depotId, entry] of depotMap.entries()) {
    const depot = entry.depot ?? {};
    const capacity =
      depot.MechanicHours ??
      depot.mechanicHours ??
      depot.capacity ??
      depot.MechanicHoursAvailable ??
      depot.hours ??
      0;

    const selected = scheduleDepotTasks(entry.vehicles, capacity || 0);

    const totalImpact = selected.reduce((s, it) => {
      const val = it.Impact ?? it.impact ?? it.score ?? it.importance ?? 0;
      return s + Number(val || 0);
    }, 0);
    const totalDuration = selected.reduce((s, it) => {
      const dur =
        it.Duration ??
        it.duration ??
        it.serviceDuration ??
        it.hours ??
        it.mechanicHours ??
        0;
      return s + Number(dur || 0);
    }, 0);

    result[String(depotId)] = {
      depotId,
      capacity,
      selected,
      totalImpact,
      totalDuration,
    };

    await Log(
      "backend",
      "info",
      "service",
      `Depot ${String(depotId)} scheduled ${selected.length} vehicles impact=${totalImpact} duration=${totalDuration}/${capacity}`,
    );
  }

  return result;
}
