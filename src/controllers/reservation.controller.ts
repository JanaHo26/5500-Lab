import { Request, Response } from "express";
import {
  createReservation,
  cancelReservation,
  getActiveReservationsForUser,
} from "../services/reservation.service";
import {
  Reservation as ReservationDTO,
  ReservationInput,
} from "../types/reservation";
import { ErrorResponse } from "../types/common";
import { currentUser } from "../middleware/auth";
import { ForbiddenError } from "../errors/AppError";

// POST /api/v1/reservations
export async function postReservation(
  req: Request,
  res: Response<ReservationDTO | ErrorResponse>,
): Promise<void> {
  const caller = currentUser(req);
  const body = (req.body ?? {}) as Partial<ReservationInput>;

  // the owner always comes from the verified token. A body that names a
  // different user is an attempt to book on someone else's behalf.
  if (body.userId !== undefined && body.userId !== caller.id) {
    throw new ForbiddenError("You can only create reservations for yourself.");
  }

  // copy only the allowed fields (no mass assignment of anything else)
  const input: ReservationInput = {
    resourceId: body.resourceId as string,
    userId: caller.id,
    startTime: body.startTime as string,
    endTime: body.endTime as string,
  };
  const reservation = await createReservation(input);
  res.status(201).json(reservation);
}

// PATCH /api/v1/reservations/:id/cancel
export async function patchCancelReservation(
  req: Request,
  res: Response<ReservationDTO | ErrorResponse>,
): Promise<void> {
  const rawId = req.params.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;

  const reservation = await cancelReservation(id);
  res.status(200).json(reservation);
}

// GET /api/v1/reservations/user/:userId
export async function getUserReservations(
  req: Request,
  res: Response<ReservationDTO[] | ErrorResponse>,
): Promise<void> {
  const rawUserId = req.params.userId;
  const userId = Array.isArray(rawUserId) ? rawUserId[0] : rawUserId;

  const result = await getActiveReservationsForUser(userId);
  res.status(200).json(result);
}
