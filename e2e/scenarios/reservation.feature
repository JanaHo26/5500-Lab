Feature: Campus Resource Reservation Engine
  As a student
  I want to reserve campus resources from the CampusHub home page
  So that I can use a room or a piece of equipment without double-booking anyone

  Background:
    Given the resource catalog contains "Study Room 302", "3D Printer A" and "Projector 9"
    And the student has no active reservations

  Scenario: Student successfully reserves an available study room
    Given a student is on the CampusHub home page
    When they filter resources by type "ROOM"
    And they select "Study Room 302"
    And they submit a reservation for tomorrow from "10:00" to "11:00"
    Then they should see a "Reservation confirmed: Study Room 302." success message
    And the reservation should appear in their "My reservations" list

  Scenario: Student receives conflict alert on double-booking
    Given a resource "3D Printer A" is already reserved by another student tomorrow from "14:00" to "15:00"
    And a student is on the CampusHub home page
    When they filter resources by type "EQUIPMENT"
    And they select "3D Printer A"
    And they submit a reservation for tomorrow from "14:00" to "15:00"
    Then the system should display a conflict alert "Resource is already reserved for this time slot."
    And the reservation request should not be created

  Scenario: Student cannot book a resource that is marked unavailable
    Given a student is on the CampusHub home page
    When they filter resources by type "EQUIPMENT"
    Then "Projector 9" should be shown as "Unavailable"
    And its "Book" button should be disabled

  Scenario: Student is told to fix an end time that is before the start time
    Given a student is on the CampusHub home page
    When they select "Study Room 302"
    And they submit a reservation for tomorrow from "11:00" to "10:00"
    Then they should see the validation alert "End time must be after start time."
    And the reservation request should not be created
