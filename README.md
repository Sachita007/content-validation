# AI-Powered Media Processing Microservice

Authenticated image upload and asynchronous AI enrichment system. Users sign up, upload JPG/PNG/WEBP images, receive a job id immediately, and later view generated captions, detected labels, SafeSearch results, flagged status, failed-job retries, and live job updates.

The implementation is a TypeScript PERN-style monorepo: React web UI, Express API, PostgreSQL/Prisma, Redis/BullMQ queue, worker service, S3-compatible object storage, Docker Compose for local development, and AWS k3s deployment.

## Live deployment

| Item | URL / value |
| --- | --- |
| Web app | `http://13.205.206.34/` |
| Swagger UI | `http://13.205.206.34/api/docs` |
| Raw OpenAPI document | `http://13.205.206.34/api/openapi.json` |
| Health check | `http://13.205.206.34/api/health` |
| Deployment type | AWS deployment on EC2 + single-node k3s |

The deployed environment uses HTTP by Elastic IP. There is no custom domain or TLS certificate yet.

## Requirements coverage

| Requirement | Implementation |
| --- | --- |
| User signup and login | Express auth endpoints with bcrypt password hashing. |
| Authenticated protected endpoints | Bearer JWT access token required for upload, job list/detail/result/file/retry/events, and current-user routes. |
| Auth strategy documented | Short-lived JWT access token plus HttpOnly refresh-token cookie. See [Authentication design](#authentication-design). |
| JPG, PNG, WEBP only | API validates extension, declared MIME type, and file signature. |
| 5MB upload limit | Enforced at the API layer. |
| Return job id immediately | Upload returns `202 Accepted` with `jobId` after storage, database record creation, and queue enqueue. |
| Durable file storage | Local Docker uses MinIO. AWS deployment uses a private S3 bucket. |
| Queue-based processing | BullMQ on Redis queues `{ jobId }` payloads for workers. |
| Sequential AI pipeline | Worker downloads image, generates caption, detects labels, then runs SafeSearch. |
| Captioning | Hugging Face Router image-captioning request. |
| Labels and safety | Google Cloud Vision API label detection and SafeSearch. |
| Queryable results | PostgreSQL stores jobs, attempts, results, safety data, flagged categories, and notifications. |
| Minimal UI | React app supports signup/login, upload, job list, job detail/result review, source-file access, retry, and live updates. |
| Job status updates | Authenticated Server-Sent Events stream plus durable state reads. |
| Retry failed job | `POST /api/jobs/:jobId/retry` and UI retry action. |
| Flagged content | SafeSearch `LIKELY` or `VERY_LIKELY` categories mark `flagged=true`; the job list shows a distinct flagged badge and result details list categories. |
| In-app notification choice | Worker stores notification records for completed, failed, and flagged jobs; flagged state is surfaced in the job list/detail UI. |
| API collection | Swagger/OpenAPI is available at `/api/docs` and `/api/openapi.json`. |
| Docker containerization | API, worker, web, Postgres, Redis, and MinIO are wired in `docker-compose.yml`. |
| Kubernetes bonus | AWS deployment runs the app in single-node k3s on EC2. |
| CI/CD | GitHub Actions runs CI and deploys to k3s through AWS OIDC, ECR, S3, and SSM. |

## Architecture

```mermaid
flowchart LR
  subgraph Client["Client"]
    Browser["Browser"]
    Web["React web app<br/>signup, login, upload, jobs, retry"]
  end

  subgraph ApiService["API service: Express"]
    API["HTTP API<br/>/api/*"]
    Auth["Auth module<br/>JWT access token + HttpOnly refresh cookie"]
    Upload["Upload module<br/>5MB limit + extension + MIME + signature checks"]
    JobApi["Job module<br/>list, detail, result, source file, retry"]
    Events["SSE module<br/>durable job.updated stream"]
  end

  subgraph DurableState["Durable state"]
    Postgres[(PostgreSQL<br/>users, tokens, media, jobs, attempts, results, notifications)]
    ObjectStore[(S3-compatible object storage<br/>MinIO locally, AWS S3 deployed)]
  end

  subgraph AsyncPipeline["Async processing pipeline"]
    Queue[(Redis + BullMQ<br/>process-image queue)]
    Worker["Worker service<br/>loads job and records attempts"]
    Caption["Caption step<br/>Hugging Face"]
    Labels["Label detection step<br/>Google Vision"]
    Safety["SafeSearch step<br/>Google Vision"]
  end

  Browser --> Web
  Web -->|JSON, multipart upload| API
  Web -->|authenticated SSE| Events

  API --> Auth
  API --> Upload
  API --> JobApi
  API --> Events

  Auth --> Postgres
  Upload -->|store original bytes| ObjectStore
  Upload -->|create MediaFile + Job| Postgres
  Upload -->|enqueue jobId| Queue
  JobApi -->|read jobs and results| Postgres
  JobApi -->|create signed source URL| ObjectStore
  Events -->|poll durable job snapshot| Postgres

  Worker -->|consume jobId| Queue
  Worker -->|load job, update status, save result/failure| Postgres
  Worker -->|download original bytes| ObjectStore
  Worker --> Caption --> Labels --> Safety
  Safety -->|flagged categories + normalized result| Worker
```

The API handles synchronous user-facing work: authentication, upload validation, storage writes, database records, queue enqueueing, job reads, retries, signed file URLs, and SSE streams. The worker handles slow provider calls and durable result persistence.

### Service responsibility boundaries

```mermaid
flowchart TB
  subgraph ApiResponsibilities["API service responsibilities"]
    A1["Reject unauthenticated protected requests"]
    A2["Validate uploads before storage"]
    A3["Create durable media and job records"]
    A4["Enqueue processing work"]
    A5["Expose job state, results, retries, signed file URLs"]
    A6["Stream job updates to the browser"]
  end

  subgraph WorkerResponsibilities["Worker service responsibilities"]
    W1["Claim queued jobs"]
    W2["Record each processing attempt"]
    W3["Download original image bytes"]
    W4["Run caption, label, and safety providers sequentially"]
    W5["Persist completed, flagged, or failed results"]
    W6["Create notification records"]
  end

  subgraph SharedInfrastructure["Shared infrastructure"]
    DB[(PostgreSQL)]
    Store[(S3-compatible object storage)]
    Redis[(Redis + BullMQ)]
  end

  ApiResponsibilities --> DB
  ApiResponsibilities --> Store
  ApiResponsibilities --> Redis
  WorkerResponsibilities --> DB
  WorkerResponsibilities --> Store
  WorkerResponsibilities --> Redis
```

### Upload and processing flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant DB as PostgreSQL
  participant S as S3 or MinIO
  participant Q as Redis/BullMQ
  participant W as Worker
  participant HF as Hugging Face
  participant GV as Google Vision

  B->>A: POST /api/media/upload
  A->>A: Authenticate user
  A->>A: Validate size, extension, MIME, file signature
  A->>S: Store original image bytes
  A->>DB: Create MediaFile and Job
  A->>Q: Enqueue { jobId }
  A-->>B: 202 Accepted + jobId
  W->>Q: Consume job
  W->>DB: Mark attempt started and job processing
  W->>S: Download image bytes
  W->>HF: Generate caption
  W->>GV: Detect labels
  W->>GV: Run SafeSearch
  W->>DB: Save JobResult, attempts, notifications
  W->>DB: Mark completed or failed
  B->>A: GET /api/jobs/:jobId/events
  A-->>B: job.updated events until completed or failed
```

### AWS deployment architecture

```mermaid
flowchart LR
  Dev["Developer<br/>push to main"] --> GHA["GitHub Actions<br/>CI + deploy"]

  GHA -->|OIDC role, no AWS keys| AWS["AWS deployment pipeline"]
  AWS -->|push images| ECR[(ECR<br/>API, worker, web images)]
  AWS -->|send command| SSM["AWS SSM<br/>no SSH"]

  SSM --> EC2["EC2 t3.medium<br/>single-node k3s"]
  ECR -->|image pulls| EC2

  User["User browser"] -->|HTTP| EIP["Elastic IP<br/>13.205.206.34"]
  EIP --> EC2

  EC2 --> Web["web pod"]
  EC2 --> API["api pod"]
  EC2 --> Worker["worker pod"]
  EC2 --> Redis[(Redis pod)]

  API --> RDS[(RDS Postgres)]
  Worker --> RDS
  API --> S3[(S3 media bucket)]
  Worker --> S3
  Worker --> AI["Hugging Face<br/>Google Vision"]
```

### CI/CD deployment flow

```mermaid
sequenceDiagram
  participant Dev as Developer
  participant GH as GitHub Actions
  participant IAM as AWS IAM/OIDC
  participant ECR as Amazon ECR
  participant S3 as Deploy S3 bucket
  participant SSM as AWS SSM
  participant EC2 as EC2 k3s node
  participant K8S as Kubernetes

  Dev->>GH: Push to main or run workflow_dispatch
  GH->>IAM: Assume content-validation-github-actions-role via OIDC
  GH->>GH: Install, typecheck, lint, test, build
  GH->>ECR: Push API, worker, and web images
  GH->>S3: Upload releases/<sha>/deploy.tgz
  GH->>SSM: Send AWS-RunShellScript command
  SSM->>EC2: Execute base64-encoded bash deployment wrapper
  EC2->>S3: Download deploy.tgz
  EC2->>ECR: Refresh image pull secret
  EC2->>SSM: Read /content-validation/prod/* parameters
  EC2->>K8S: Apply namespace, config, secrets, Redis
  EC2->>K8S: Run Prisma migration job
  EC2->>K8S: Apply API, worker, web, ingress, HPA
  EC2->>K8S: Set exact image tags and wait for rollouts
  EC2->>EC2: Check http://127.0.0.1/api/health
```

### Data model and job state

```mermaid
erDiagram
  User {
    uuid id PK
    string email UK
    string name
    string passwordHash
    datetime createdAt
  }

  RefreshToken {
    uuid id PK
    uuid userId FK
    string tokenHash UK
    datetime expiresAt
    datetime revokedAt
  }

  MediaFile {
    uuid id PK
    uuid userId FK
    string originalFilename
    string storageKey UK
    string mimeType
    int sizeBytes
    string checksum
  }

  Job {
    uuid id PK
    uuid userId FK
    uuid mediaFileId FK
    enum status
    string queueJobId UK
    int attemptCount
    string lastErrorCode
    string lastErrorMessage
    datetime processingStartedAt
    datetime processingFinishedAt
  }

  JobResult {
    uuid id PK
    uuid jobId FK
    string caption
    json labels
    json safetyResult
    boolean flagged
    stringArray flaggedCategories
    json rawCaptionResponse
    json rawLabelResponse
    json rawSafetyResponse
  }

  JobAttempt {
    uuid id PK
    uuid jobId FK
    int attemptNumber
    enum status
    string failedStep
    string errorCode
    string errorMessage
    datetime startedAt
    datetime finishedAt
  }

  Notification {
    uuid id PK
    uuid userId FK
    uuid jobId FK
    enum type
    string message
    datetime readAt
    datetime createdAt
  }

  User ||--o{ RefreshToken : owns
  User ||--o{ MediaFile : uploads
  User ||--o{ Job : owns
  User ||--o{ Notification : receives
  MediaFile ||--o{ Job : processed_as
  Job ||--o| JobResult : produces
  Job ||--o{ JobAttempt : records
  Job ||--o{ Notification : triggers
```

```mermaid
stateDiagram-v2
  [*] --> pending: API creates job row
  pending --> queued: BullMQ enqueue succeeds
  queued --> processing: worker starts attempt
  processing --> queued: transient failure with attempts remaining
  processing --> completed: caption, labels, and safety saved
  processing --> failed: final failure recorded
  failed --> queued: user retries failed job
  completed --> [*]
  failed --> [*]

  note right of queued
    Queue payload is only jobId.
    PostgreSQL remains the source of truth.
  end note

  note right of completed
    JobResult stores caption, labels,
    SafeSearch output, flagged,
    and flaggedCategories.
  end note

  note right of failed
    Job keeps lastErrorCode/message.
    JobAttempt keeps failedStep
    and per-attempt errors.
  end note
```

`flagged` is result metadata, not a separate job status. It is stored on `JobResult` with `flaggedCategories` so completed jobs can still be shown as safe or flagged.

## Repository layout

```txt
apps/
  api/       Express API service and Swagger/OpenAPI document
  worker/    BullMQ image-processing worker
  web/       React web app

packages/
  database/  Prisma client helper and generated client exports
  logger/    Pino-backed structured logger
  queue/     BullMQ queue wrapper
  shared/    Shared types and constants
  storage/   S3-compatible object storage wrapper

k8s/         Kubernetes manifests for the AWS k3s deployment
scripts/     SSM/k3s deployment scripts
prisma/      Prisma schema and migrations
```

## Local setup

### Prerequisites

- Node.js `>=22`
- pnpm `10.25.0` through Corepack
- Docker and Docker Compose
- Hugging Face API token
- Google Cloud Vision API key

### Environment file

Copy the example file:

```sh
cp .env.example .env
```

Set at least these values before using the full AI pipeline:

```txt
JWT_ACCESS_SECRET=replace-with-at-least-32-random-characters
HUGGINGFACE_API_TOKEN=your-hugging-face-token
GOOGLE_VISION_API_KEY=your-google-vision-api-key
```

The local Docker setup already points API and worker containers at Compose services for Postgres, Redis, and MinIO.

### Run with Docker Compose

Build and start the local stack:

```sh
docker compose up --build
```

For a fresh local database, apply migrations once from another terminal after Postgres is healthy:

```sh
docker compose exec api pnpm run db:deploy
```

Local URLs:

| Service | URL |
| --- | --- |
| Web app | `http://localhost:5173/` |
| API base | `http://localhost:4000/api` |
| Swagger UI | `http://localhost:4000/api/docs` |
| Raw OpenAPI | `http://localhost:4000/api/openapi.json` |
| MinIO console | `http://localhost:9001/` |

Local MinIO credentials from `docker-compose.yml`:

```txt
username: minioadmin
password: minioadmin
bucket: media-uploads
```

Reset local Docker data:

```sh
docker compose down -v
```

### Run services with pnpm

Install dependencies:

```sh
corepack enable
pnpm install
pnpm run db:generate
```

Start infrastructure with Docker:

```sh
docker compose up -d postgres redis minio minio-create-bucket
```

Apply migrations against the local database:

```sh
DATABASE_URL=postgres://media:media@localhost:5432/media pnpm run db:migrate
```

Run services in separate terminals:

```sh
pnpm run dev:api
pnpm run dev:worker
pnpm run dev:web
```

When running API/worker directly on the host, adjust `.env` hostnames from Compose service names to localhost values where needed:

```txt
DATABASE_URL=postgres://media:media@localhost:5432/media
REDIS_URL=redis://localhost:6379
S3_ENDPOINT=http://localhost:9000
VITE_API_BASE_URL=http://localhost:4000/api
```

## Environment variables

| Variable | Used by | Local default | Meaning |
| --- | --- | --- | --- |
| `NODE_ENV` | API, worker | `development` | Runtime mode. |
| `API_PORT` | API | `4000` | Express listen port. |
| `WEB_PORT` | web dev server | `5173` | Vite dev port. |
| `VITE_API_BASE_URL` | web | `http://localhost:4000/api` | Browser API base URL for local Vite. Production web defaults to `/api`. |
| `LOG_LEVEL` | API, worker | `info` | Structured log verbosity. |
| `DATABASE_URL` | API, worker, Prisma | `postgres://media:media@postgres:5432/media` | PostgreSQL DSN. |
| `REDIS_URL` | API, worker | `redis://redis:6379` | Redis connection string for BullMQ. |
| `QUEUE_ATTEMPTS` | API queue producer | `3` | Number of BullMQ attempts per job. |
| `QUEUE_BACKOFF_DELAY_MS` | API queue producer | `5000` | Delay between queue retries. |
| `QUEUE_REMOVE_ON_COMPLETE_COUNT` | API queue producer | `1000` | Completed BullMQ job retention count. |
| `QUEUE_REMOVE_ON_FAIL_COUNT` | API queue producer | `5000` | Failed BullMQ job retention count. |
| `BULLMQ_CONCURRENCY` | worker | `5` | Concurrent jobs per worker pod/container. |
| `JOB_UPDATES_POLL_INTERVAL_MS` | API SSE | `1000` | Server-side job state polling interval for SSE. |
| `JOB_UPDATES_HEARTBEAT_INTERVAL_MS` | API SSE | `15000` | SSE keep-alive comment interval. |
| `JOB_UPDATES_CLIENT_RETRY_MS` | API SSE | `5000` | SSE client reconnect hint. |
| `JWT_ACCESS_SECRET` | API | none | Secret for signing access tokens. Must be at least 32 characters. |
| `ACCESS_TOKEN_TTL_SECONDS` | API | `900` | Access token lifetime. |
| `REFRESH_TOKEN_TTL_DAYS` | API | `30` | Refresh token lifetime. |
| `REFRESH_COOKIE_NAME` | API | `refresh_token` | HttpOnly refresh cookie name. |
| `COOKIE_SECURE` | API | `false` | Set `true` only when serving HTTPS. |
| `CORS_ORIGIN` | API | `http://localhost:5173` | Allowed browser origin. |
| `S3_ENDPOINT` | API, worker | `http://minio:9000` | Optional custom S3 endpoint. Used for MinIO locally. Omit for AWS S3. |
| `S3_REGION` | API, worker | `us-east-1` | S3 signing region. |
| `S3_BUCKET` | API, worker | `media-uploads` | Bucket for original image objects. |
| `S3_ACCESS_KEY_ID` | API, worker | `minioadmin` | S3-compatible access key. |
| `S3_SECRET_ACCESS_KEY` | API, worker | `minioadmin` | S3-compatible secret key. |
| `S3_FORCE_PATH_STYLE` | API, worker | `true` locally | Required for MinIO; `false` for AWS S3. |
| `SIGNED_URL_TTL_SECONDS` | API, worker | `300` | Source-file signed URL lifetime. |
| `HUGGINGFACE_API_TOKEN` | worker | none | Token for Hugging Face image captioning. |
| `HUGGINGFACE_CAPTION_MODEL` | worker | `zai-org/GLM-4.6V-Flash:zai-org` | Caption model sent to Hugging Face Router. |
| `HUGGINGFACE_CAPTION_ENDPOINT` | worker | `https://router.huggingface.co/v1/chat/completions` | Caption provider endpoint. |
| `HUGGINGFACE_CAPTION_PROMPT` | worker | concise caption prompt | Prompt sent with image input. |
| `GOOGLE_VISION_API_KEY` | worker | none | Google Cloud Vision API key. |
| `GOOGLE_VISION_ENDPOINT` | worker | Google Vision `images:annotate` endpoint | Optional override for tests or alternate endpoint. |
| `GOOGLE_VISION_MAX_LABELS` | worker | `20` | Maximum label annotations requested. |

### How to obtain provider keys

Hugging Face:

1. Create or open a Hugging Face account.
2. Create an access token with permission to call inference providers/router APIs.
3. Set `HUGGINGFACE_API_TOKEN` in `.env`.
4. Keep the default model/endpoint unless changing to another supported image-capable model.

Google Cloud Vision:

1. Create or select a Google Cloud project.
2. Enable the Cloud Vision API.
3. Create an API key.
4. Restrict the key to the Cloud Vision API where possible.
5. Set `GOOGLE_VISION_API_KEY` in `.env`.

## API documentation and endpoints

Swagger UI is served by the API at:

```txt
/api/docs
```

The raw OpenAPI 3.0 document is served at:

```txt
/api/openapi.json
```

Base path: `/api`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | No | Health check. |
| `POST` | `/api/auth/signup` | No | Create account and issue session. |
| `POST` | `/api/auth/login` | No | Login and issue session. |
| `POST` | `/api/auth/refresh` | Refresh cookie | Rotate refresh token and issue new access token. |
| `POST` | `/api/auth/logout` | Refresh cookie optional | Revoke refresh token cookie when present. |
| `GET` | `/api/auth/me` | Bearer token | Return current user. |
| `POST` | `/api/media/upload` | Bearer token | Upload image and enqueue processing. |
| `GET` | `/api/jobs` | Bearer token | List authenticated user's jobs. |
| `GET` | `/api/jobs/:jobId` | Bearer token | Get job detail and result when available. |
| `GET` | `/api/jobs/:jobId/result` | Bearer token | Get normalized result. |
| `GET` | `/api/jobs/:jobId/file` | Bearer token | Get short-lived signed source-file URL. |
| `POST` | `/api/jobs/:jobId/retry` | Bearer token | Retry a failed job. |
| `GET` | `/api/jobs/:jobId/events` | Bearer token | Stream job updates with SSE. |

## Authentication design

The app uses short-lived JWT access tokens and HttpOnly refresh-token cookies.

Reasoning:

- Bearer access tokens are simple for API clients and the React app.
- Short access-token lifetime limits the blast radius of a leaked access token.
- Refresh tokens are stored as HttpOnly cookies so browser JavaScript cannot read them.
- Refresh tokens are hashed before storage in PostgreSQL.
- Refresh-token rotation allows the server to replace and revoke sessions.

The production cookie currently has `COOKIE_SECURE=false` because the deployed environment is HTTP by IP. This must become `true` after adding HTTPS.

## Processing, failures, and retries

Job lifecycle:

```txt
pending -> queued -> processing -> completed
                         └-> failed
failed -> queued          // retry path
```

Failure handling:

- Each worker run creates a `JobAttempt`.
- The worker records the failed step, error code, and error message.
- Transient provider failures can be retried by BullMQ within configured attempts.
- Final failures mark the job `failed` and create a failure notification record.
- Users can retry only failed jobs.
- Retrying a failed job resets durable job state and enqueues a fresh BullMQ job.

Flagged content handling:

- Google SafeSearch categories are `adult`, `spoof`, `medical`, `violence`, and `racy`.
- `LIKELY` or `VERY_LIKELY` marks the result as flagged.
- Flagged categories are stored in `JobResult.flaggedCategories`.
- The job list shows a flagged badge and the job detail shows SafeSearch signals.

## CI/CD and AWS deployment

Detailed AWS notes are in [`docs/deployment-aws-k3s.md`](docs/deployment-aws-k3s.md). The important deployment resources are also summarized here.

### AWS resources

| Area | Resource | Name / id | Purpose |
| --- | --- | --- | --- |
| Region | AWS region | `ap-south-1` | All AWS resources are in Mumbai. |
| Network | Default VPC | `vpc-065a869e44a03eb13` | Existing VPC used by EC2 and RDS. |
| Network | EC2 security group | `content-validation-k3s-ec2-sg` / `sg-0a3bb971d8b8b4891` | Allows public HTTP/HTTPS traffic to Traefik. |
| Network | RDS security group | `content-validation-rds-sg` / `sg-0d3c4c32cb3200e3d` | Allows Postgres only from the EC2 security group. |
| Compute | EC2 instance | `i-0958da42c53351eb9` | Runs k3s and application workloads. |
| Compute | Elastic IP | `13.205.206.34` | Stable public IP for the app. |
| Database | RDS Postgres | `content-validation-postgres` | Managed PostgreSQL database. |
| Storage | Media S3 bucket | `content-validation-media-304152263737-ap-south-1` | Private uploaded media storage. |
| Storage | Deploy S3 bucket | `content-validation-deploy-304152263737-ap-south-1` | Stores deployment archives for SSM deploys. |
| Registry | ECR API repo | `content-validation-api` | API images. |
| Registry | ECR worker repo | `content-validation-worker` | Worker images. |
| Registry | ECR web repo | `content-validation-web` | Web images. |
| IAM | EC2 role | `content-validation-ec2-k3s-role` | Lets EC2 use SSM, ECR pull, SSM Parameter Store, and deploy S3 reads. |
| IAM | GitHub Actions role | `content-validation-github-actions-role` | Lets GitHub Actions push images and send SSM deploy commands. |
| IAM | S3 app user | `content-validation-s3-user` | Scoped media bucket credentials for API/worker. |
| SSM | Parameter path | `/content-validation/prod/*` | Stores deployed secrets and config. |

### What SSM does here

AWS Systems Manager is used for two jobs:

1. **Run Command**: GitHub Actions asks AWS to run the deployment script on EC2. This replaces SSH. Port `22` is not open.
2. **Parameter Store**: production secrets are stored under `/content-validation/prod/*`; the deploy script reads them and creates Kubernetes secrets.

Deployment flow:

1. Push to `main` starts GitHub Actions.
2. GitHub Actions assumes the AWS role through GitHub OIDC.
3. It builds API, worker, and web Docker images.
4. It pushes SHA and `latest` image tags to ECR.
5. It uploads `deploy.tgz` containing `k8s/` and `scripts/deploy-k3s.sh` to the deploy S3 bucket.
6. It sends an SSM `AWS-RunShellScript` command to EC2.
7. EC2 downloads the archive, refreshes Kubernetes secrets, runs Prisma migrations, updates deployments, waits for rollouts, and checks `/api/health`.

No AWS access keys are stored in GitHub. The GitHub role trust policy is scoped to:

```txt
repo:Sachita007/content-validation:ref:refs/heads/main
```

### GitHub Actions workflows

`.github/workflows/ci.yml` runs on pull requests and pushes to `main`:

```sh
pnpm install --frozen-lockfile
pnpm run db:generate
pnpm run typecheck
pnpm run lint
pnpm test
pnpm run build
docker build api/worker/web
```

`.github/workflows/deploy.yml` runs on pushes to `main` and manual dispatch:

- Assumes the AWS OIDC role.
- Logs in to ECR.
- Builds and pushes API, worker, and web images.
- Deploys through SSM to the k3s EC2 instance.

## Design decisions and assumptions

| Decision | Why |
| --- | --- |
| PERN-style stack | PostgreSQL, Express, React, and Node fit the requirement and keep the architecture easy to review. |
| API and worker are separate services | Uploads return immediately and slow AI calls do not block request threads. |
| PostgreSQL is the source of truth | Jobs, attempts, results, refresh tokens, and notifications need durable relational state. |
| Redis/BullMQ queue | Simple durable queue semantics, retries, backoff, and worker concurrency. |
| S3-compatible storage wrapper | Local MinIO and AWS S3 use the same app code. |
| Server-Sent Events for updates | Job updates are one-way server-to-browser events; SSE is simpler than WebSockets for this use case. |
| JWT access token + HttpOnly refresh cookie | Good balance of API simplicity and browser token safety. |
| Store notification rows instead of email | Avoids email-provider setup while keeping durable in-app notification state. |
| Single-node k3s on EC2 | Provides Kubernetes deployment experience without full production cluster cost. |
| SSM instead of SSH | Avoids SSH keys in CI and does not require opening port 22. |
| RDS for Postgres | Managed backups, encryption, and simpler operation than running Postgres in k3s. |
| Redis in k3s for now | Acceptable for this deployment; managed Redis can be added later. |
| CPU HPA first | Built-in Kubernetes autoscaling is simple; queue-depth scaling can be added with KEDA later. |

Assumptions:

- Uploaded files are images only, not videos or arbitrary documents.
- Images larger than 5MB are rejected instead of resized.
- Provider API failures are normal operational failures and should be visible as failed jobs with retry support.
- Flagged content is not deleted automatically; it remains queryable but visibly flagged.
- The deployed environment is production-like, but not a highly available production system.

## Scalability notes

Adding more worker replicas helps when the bottleneck is CPU, Redis queue throughput, or available provider quota. It does not help if the bottleneck is provider rate limits, single-node capacity, database saturation, or S3/network throughput.

For 10x load, I would change these first:

- Move Redis to managed Redis or a dedicated Redis node.
- Add KEDA worker autoscaling based on BullMQ queue depth instead of CPU only.
- Move from single-node k3s to a multi-node cluster or EKS.
- Put an ALB in front of ingress and add domain/TLS.
- Add provider rate-limit handling, circuit breakers, and dead-letter queue reporting.
- Add object lifecycle policies for old uploads if retention is not indefinite.
- Add metrics and dashboards for queue depth, processing latency, provider failures, and API latency.

## Known limitations and future improvements

- Deployment is single-node k3s; EC2 failure takes down the app.
- No domain or TLS yet; the live app is HTTP by Elastic IP.
- `COOKIE_SECURE=false` until HTTPS exists.
- Redis runs inside k3s with node-local persistence.
- Worker autoscaling is CPU-based, not queue-depth-based yet.
- RDS TLS currently uses `sslmode=require&uselibpqcompat=true`; a hardened setup should mount the AWS RDS CA bundle and verify certificates.
- There is no separate notification inbox screen yet; flagged status is surfaced in job list/detail and notification records are stored.
- Provider free tiers and rate limits can cause processing failures.
- No blue-green deployment yet; Kubernetes rolling updates are used.
- Workers remain rolling-update based because old and new workers processing the same queue can be unsafe if job payloads change incompatibly.

## Verification commands

```sh
pnpm run db:generate
pnpm run typecheck
pnpm run lint
pnpm test
pnpm run build
```

The test suite includes API service tests, upload validation tests, auth token tests, job update stream tests, worker provider parsing tests, worker processing tests, and shared type tests.

## Useful production commands

Manual deployment from a machine with AWS credentials:

```sh
AWS_REGION=ap-south-1 \
DEPLOY_BUCKET=content-validation-deploy-304152263737-ap-south-1 \
EC2_INSTANCE_ID=i-0958da42c53351eb9 \
API_IMAGE=304152263737.dkr.ecr.ap-south-1.amazonaws.com/content-validation-api:latest \
WORKER_IMAGE=304152263737.dkr.ecr.ap-south-1.amazonaws.com/content-validation-worker:latest \
WEB_IMAGE=304152263737.dkr.ecr.ap-south-1.amazonaws.com/content-validation-web:latest \
scripts/send-ssm-deploy.sh
```

Cluster checks through SSM or on the EC2 instance:

```sh
kubectl get pods -n media
kubectl get ingress -n media
kubectl logs -n media deployment/api
kubectl logs -n media deployment/worker
```
