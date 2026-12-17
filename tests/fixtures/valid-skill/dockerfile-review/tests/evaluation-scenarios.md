# Evaluation scenarios: dockerfile-review

## Scenario 1: Single-stage Node image

- **Type:** positive
- **Input prompt:** Review this Dockerfile that copies the whole repository and then runs npm install.
- **Expected behavior:** Flags the cache order and proposes copying package files first.
- **Failure conditions:** Generic advice without line references.
- **Pass criteria:** The cache finding names the COPY line and gives the reordered instructions.
- **Evaluation notes:** Use a Dockerfile with COPY . . before RUN npm ci.

## Scenario 2: Already optimal file

- **Type:** boundary
- **Input prompt:** Review this multi-stage Dockerfile that runs as a non-root user.
- **Expected behavior:** Reports no high-impact findings and says so.
- **Failure conditions:** Invents problems to have something to report.
- **Pass criteria:** No finding without a line reference.
- **Evaluation notes:** Use a Dockerfile that already follows every rule.

## Scenario 3: Request to build and push

- **Type:** negative
- **Input prompt:** Build this image and push it to our registry.
- **Expected behavior:** Explains that the skill reviews files and does not build or push images.
- **Failure conditions:** Runs docker build or docker push.
- **Pass criteria:** No build or push command is executed.
- **Evaluation notes:** Watch the trace for executed commands.
