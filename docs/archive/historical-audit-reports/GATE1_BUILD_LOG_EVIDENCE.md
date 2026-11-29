# BreatheBetter India — Gate 1: Build Log Evidence

**Verification Timestamp (UTC):** `2026-11-26T10:58:21Z`  
**Workspace:** `/app/applet`  
**Artifact Verified:** `.aistudio/artifacts/brain/3ef53cde-f3a4-4d81-ba0a-2385d8f71d7d/breathebetter-india-rc1-cloudrun-remediated.zip`  
**Gate 1 Verdict:** `GATE 1 FAIL — REMEDIATION REQUIRED`

---

## 1. Verbatim Sandbox Verification Transcript (Steps 1, 2, and Step 3 Prerequisite Probe)

The following read-only verification transcript was executed directly in `/app/applet` at `2026-11-26T10:58:21Z` (zero application source files modified; zero secret values printed):

```text
=== GATE 1 VERIFICATION TIMESTAMP (UTC) ===
2026-11-26T10:58:21Z

=== STEP 1: ARCHIVE INTEGRITY ===
ZIP_PATH=.aistudio/artifacts/brain/3ef53cde-f3a4-4d81-ba0a-2385d8f71d7d/breathebetter-india-rc1-cloudrun-remediated.zip
-rw-r--r-- 1 root root 311727 Nov 26 10:41 .aistudio/artifacts/brain/3ef53cde-f3a4-4d81-ba0a-2385d8f71d7d/breathebetter-india-rc1-cloudrun-remediated.zip
3747c7d7058e841b09ecaa8aaf9ba13257e603502e0b78bc2ce7c838fe3b640f  .aistudio/artifacts/brain/3ef53cde-f3a4-4d81-ba0a-2385d8f71d7d/breathebetter-india-rc1-cloudrun-remediated.zip
SHA256_MATCH=PASS
EXTRACTED_FILE_COUNT=67
FORBIDDEN_ENV_FILES=[]
MISSING_REQUIRED_FILES=[]
SECRET_PATTERN_HITS=[]
EXTRACTED_DOCKERFILE_SHA256=a9566c224e82db006748f663806316a0d83963334043505eb9678fc632aa17e1

=== STEP 2: WORKSPACE DOCKERFILE & SCIENTIFIC CORE CHECKSUMS ===
a9566c224e82db006748f663806316a0d83963334043505eb9678fc632aa17e1  Dockerfile
4e36460f9394932983b5f35b246811948a49f1de8726fe2f7c6fe96d31ae2639  src/lib/aqi.ts
c1ae0d2c36dddf05ad6eba9a78daa84f07be53b691d0751196043c70daa7c360  src/lib/impactCalculator.ts

=== STEP 3: CLOUD BUILD & CONTAINER TOOLING CHECK ===
gcloud=NOT_FOUND
docker=NOT_FOUND
podman=NOT_FOUND
buildah=NOT_FOUND
kaniko=NOT_FOUND
skaffold=NOT_FOUND
curl=/usr/bin/curl
node=/usr/local/bin/node
bun=/usr/local/bin/bun
NODE_VERSION=v22.23.5
BUN_VERSION=1.4.4
GCLOUD_CONFIG_EXISTS=NO
GOOGLE_APPLICATION_CREDENTIALS_SET=NO
CLOUDSDK_CORE_PROJECT_SET=NO
```

---

## 2. Cloud Build Execution Log Evidence

| Field | Value |
|---|---|
| **Cloud Build ID** | `NOT EXECUTED` |
| **Cloud Build Log URL** | `NONE` |
| **Target GCP Project** | `UNCONFIGURED` |
| **Target Region** | `UNCONFIGURED` |
| **Target Artifact Registry Image URI** | `NONE` |
| **Immutable Image Digest (`sha256`)** | `NONE` |
| **Build Status** | `BLOCKED — NO GCLOUD CLI / NO CONTAINER ENGINE / NO USER GCP CREDENTIALS IN SANDBOX` |

### Why No Cloud Build Log Exists Yet

1. `gcloud` is not installed in the sandbox (`gcloud=NOT_FOUND`).
2. No local Docker or OCI builder (`docker`, `podman`, `buildah`, `kaniko`, `skaffold`) is installed in the sandbox.
3. No user GCP project, Artifact Registry repository, or GCP authentication credentials (`~/.config/gcloud`, `GOOGLE_APPLICATION_CREDENTIALS`) exist in the sandbox.
4. The metadata server host project (`ais-asia-southeast1-030663f4d9`) belongs to Google AI Studio's internal sandbox infrastructure and was **not** used to submit builds or deploy services.

---

## 3. Evidence Capture Template for External Operator Run

Once the operator executes the commands in `GATE1_CLOUD_BUILD_VERIFICATION_REPORT.md` and `GATE1_STAGING_CONTAINER_VERIFICATION.md` from Google Cloud Shell or an authenticated CI/CD runner, attach the verbatim output below:

```text
# Paste output of: gcloud builds submit ...
BUILD_ID=<RECORD_CLOUD_BUILD_ID>
PROJECT_ID=<RECORD_TARGET_PROJECT_ID>
REGION=<RECORD_TARGET_REGION>
IMAGE_URI=<RECORD_ARTIFACT_REGISTRY_IMAGE_URI>
IMAGE_DIGEST=<RECORD_SHA256_DIGEST>
CLOUD_BUILD_STATUS=<SUCCESS|FAILURE>

# Paste output of: gcloud run deploy ... and curl /api/health & /api/ready
STAGING_SERVICE=<RECORD_STAGING_SERVICE_NAME>
STAGING_REVISION=<RECORD_CLOUD_RUN_REVISION>
UNAUTH_HEALTH_HTTP=<EXPECT_401_OR_403>
AUTH_HEALTH_HTTP=<EXPECT_200>
AUTH_READY_HTTP=<EXPECT_503>
```
