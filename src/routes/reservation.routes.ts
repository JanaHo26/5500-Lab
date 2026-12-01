import { Router } from "express";
import {
  postReservation,
  patchCancelReservation,
  getUserReservations,
} from "../controllers/reservation.controller";
import {
  requireAuth,
  requireReservationOwner,
  requireSelf,
} from "../middleware/auth";
import { validateBody } from "../middleware/sanitize";

const router: Router = Router();

// ISO timestamps and ObjectIds are short; cap lengths so oversized strings
// never reach the services
const reservationBody = validateBody({
  resourceId: { type: "string", required: true, maxLength: 64 },
  startTime: { type: "string", required: true, maxLength: 64 },
  endTime: { type: "string", required: true, maxLength: 64 },
  // optional and must match the token (checked in the controller)
  userId: { type: "string", required: false, maxLength: 64 },
});

router.post("/reservations", requireAuth, reservationBody, postReservation);
router.patch(
  "/reservations/:id/cancel",
  requireAuth,
  requireReservationOwner,
  patchCancelReservation,
);
router.get(
  "/reservations/user/:userId",
  requireAuth,
  requireSelf,
  getUserReservations,
);

export default router;
