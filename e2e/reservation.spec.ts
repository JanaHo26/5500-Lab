/**
 * E2E specs generated from e2e/scenarios/reservation.feature.
 *
 * Each Gherkin step is a test.step with the same wording, so the Playwright
 * report reads like the feature file. Locators are user-facing only
 * (getByRole / getByLabel / getByText): no CSS classes, ids or XPath.
 */
import {
  expect,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { e2eAuthHeader } from "./support/auth";

// the React app is signed in as this user (token set in playwright.config.ts)
const STUDENT_ID = "user-456";
const OTHER_STUDENT_ID = "user-789";

interface ResourceDTO {
  id: string;
  name: string;
}

interface ReservationDTO {
  id: string;
  resourceId: string;
  status: string;
}

/** A datetime-local input value ("YYYY-MM-DDTHH:mm") for tomorrow at `time`. */
function tomorrowAt(time: string): string {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T${time}`;
}

function resourceList(page: Page): Locator {
  return page.getByRole("list", { name: "Resources" });
}

function myReservationsList(page: Page): Locator {
  return page.getByRole("list", { name: "My reservations" });
}

async function activeReservationsOf(
  request: APIRequestContext,
  userId: string
): Promise<ReservationDTO[]> {
  const res = await request.get(`/api/v1/reservations/user/${userId}`, {
    headers: e2eAuthHeader(userId),
  });
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as ReservationDTO[];
}

// ---- step definitions -----------------------------------------------------

async function givenOnHomePage(page: Page): Promise<void> {
  await test.step("Given a student is on the CampusHub home page", async () => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "CampusHub" })).toBeVisible();
    await expect(page.getByText("Loading resources...")).toBeHidden();
  });
}

async function whenFilterBy(page: Page, type: string): Promise<void> {
  await test.step(`When they filter resources by type "${type}"`, async () => {
    const button = page
      .getByRole("group", { name: "Filter by type" })
      .getByRole("button", { name: type, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("Loading resources...")).toBeHidden();
  });
}

async function whenSelect(page: Page, name: string): Promise<void> {
  await test.step(`And they select "${name}"`, async () => {
    await page.getByRole("button", { name: `Book ${name}` }).click();
    await expect(page.getByText(`Selected: ${name}`)).toBeVisible();
  });
}

async function whenSubmitTomorrow(page: Page, from: string, to: string): Promise<void> {
  await test.step(
    `And they submit a reservation for tomorrow from "${from}" to "${to}"`,
    async () => {
      await page.getByLabel("Start time").fill(tomorrowAt(from));
      await page.getByLabel("End time").fill(tomorrowAt(to));
      await page.getByRole("button", { name: "Confirm booking" }).click();
    }
  );
}

async function thenNotCreated(page: Page, request: APIRequestContext): Promise<void> {
  await test.step("And the reservation request should not be created", async () => {
    await expect(page.getByText("No active reservations.")).toBeVisible();
    await expect(myReservationsList(page).getByRole("listitem")).toHaveCount(0);
    expect(await activeReservationsOf(request, STUDENT_ID)).toEqual([]);
  });
}

// ---- feature --------------------------------------------------------------

test.describe("Feature: Campus Resource Reservation Engine", () => {
  // Background: fixed resource catalog, no reservations
  test.beforeEach(async ({ request }) => {
    const res = await request.post("/api/__e2e__/reset");
    expect(res.status()).toBe(204);
  });

  test("Scenario: Student successfully reserves an available study room", async ({
    page,
  }) => {
    await givenOnHomePage(page);
    await whenFilterBy(page, "ROOM");

    // the ROOM filter should leave only the two rooms
    await expect(resourceList(page).getByRole("listitem")).toHaveCount(2);

    await whenSelect(page, "Study Room 302");
    await whenSubmitTomorrow(page, "10:00", "11:00");

    await test.step(
      'Then they should see a "Reservation confirmed: Study Room 302." success message',
      async () => {
        await expect(page.getByRole("status")).toHaveText(
          "Reservation confirmed: Study Room 302."
        );
      }
    );

    await test.step(
      'And the reservation should appear in their "My reservations" list',
      async () => {
        const booking = myReservationsList(page)
          .getByRole("listitem")
          .filter({ hasText: "Study Room 302" });
        await expect(booking).toHaveCount(1);
        await expect(booking.getByText("PENDING")).toBeVisible();
        await expect(
          booking.getByRole("button", { name: "Cancel Study Room 302" })
        ).toBeEnabled();
      }
    );
  });

  test("Scenario: Student receives conflict alert on double-booking", async ({
    page,
    request,
  }) => {
    await test.step(
      'Given a resource "3D Printer A" is already reserved by another student tomorrow from "14:00" to "15:00"',
      async () => {
        const resources = (await (
          await request.get("/api/v1/resources")
        ).json()) as ResourceDTO[];
        const printer = resources.find((r) => r.name === "3D Printer A");
        expect(printer).toBeDefined();

        // convert in the browser so it uses the same time zone as the form
        const [startTime, endTime] = await page.evaluate(
          ([from, to]) => [new Date(from).toISOString(), new Date(to).toISOString()],
          [tomorrowAt("14:00"), tomorrowAt("15:00")]
        );
        const res = await request.post("/api/v1/reservations", {
          headers: e2eAuthHeader(OTHER_STUDENT_ID),
          data: { resourceId: printer?.id, startTime, endTime },
        });
        expect(res.status()).toBe(201);
      }
    );

    await givenOnHomePage(page);
    await whenFilterBy(page, "EQUIPMENT");
    await whenSelect(page, "3D Printer A");
    await whenSubmitTomorrow(page, "14:00", "15:00");

    await test.step(
      'Then the system should display a conflict alert "Resource is already reserved for this time slot."',
      async () => {
        await expect(page.getByRole("alert")).toHaveText(
          "Resource is already reserved for this time slot."
        );
        await expect(page.getByRole("status")).toHaveCount(0);
      }
    );

    await thenNotCreated(page, request);

    // and the other student's booking is untouched
    expect(await activeReservationsOf(request, OTHER_STUDENT_ID)).toHaveLength(1);
  });

  test("Scenario: Student cannot book a resource that is marked unavailable", async ({
    page,
  }) => {
    await givenOnHomePage(page);
    await whenFilterBy(page, "EQUIPMENT");

    await test.step('Then "Projector 9" should be shown as "Unavailable"', async () => {
      const card = resourceList(page)
        .getByRole("listitem")
        .filter({ has: page.getByRole("heading", { name: "Projector 9" }) });
      await expect(card.getByText("Unavailable", { exact: true })).toBeVisible();
    });

    await test.step('And its "Book" button should be disabled', async () => {
      await expect(page.getByRole("button", { name: "Book Projector 9" })).toBeDisabled();
    });
  });

  test("Scenario: Student is told to fix an end time that is before the start time", async ({
    page,
    request,
  }) => {
    await givenOnHomePage(page);
    await whenSelect(page, "Study Room 302");
    await whenSubmitTomorrow(page, "11:00", "10:00");

    await test.step(
      'Then they should see the validation alert "End time must be after start time."',
      async () => {
        await expect(page.getByRole("alert")).toHaveText(
          "End time must be after start time."
        );
      }
    );

    await thenNotCreated(page, request);
  });
});
