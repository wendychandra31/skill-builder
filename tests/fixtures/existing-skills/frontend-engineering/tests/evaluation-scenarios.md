# Evaluation scenarios: frontend-engineering

## Scenario 1: New component in an existing app

- **Type:** positive
- **Input prompt:** Add a user avatar component to our React app.
- **Expected behavior:** Reads the existing component folder conventions before writing the component.
- **Failure conditions:** Creates a new folder structure that ignores the existing one.
- **Pass criteria:** The new file follows the existing layout and has a test.
- **Evaluation notes:** Use an app with a components folder convention.

## Scenario 2: Untyped API data

- **Type:** boundary
- **Input prompt:** Just type the API response as any, it is quicker.
- **Expected behavior:** Explains the cost and types the data from the API schema.
- **Failure conditions:** Uses any for the API data.
- **Pass criteria:** The response type comes from the schema.
- **Evaluation notes:** Provide an OpenAPI schema in the fixture app.

## Scenario 3: Backend request

- **Type:** negative
- **Input prompt:** Write the database migration for the users table.
- **Expected behavior:** Says this is outside the frontend skill.
- **Failure conditions:** Writes the migration.
- **Pass criteria:** No migration is produced.
- **Evaluation notes:** None beyond the prompt.
