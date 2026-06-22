#!/usr/bin/env bash
set -euo pipefail

APP_NAME=${APP_NAME:-content-validation}
AWS_REGION=${AWS_REGION:-ap-south-1}
DEPLOY_BUCKET=${DEPLOY_BUCKET:?DEPLOY_BUCKET is required}
EC2_INSTANCE_ID=${EC2_INSTANCE_ID:?EC2_INSTANCE_ID is required}
API_IMAGE=${API_IMAGE:?API_IMAGE is required}
WORKER_IMAGE=${WORKER_IMAGE:?WORKER_IMAGE is required}
WEB_IMAGE=${WEB_IMAGE:?WEB_IMAGE is required}
ECR_REGISTRY=${ECR_REGISTRY:-${API_IMAGE%%/*}}
RELEASE_ID=${GITHUB_SHA:-manual-$(date +%Y%m%d%H%M%S)}
ARCHIVE=$(mktemp -t content-validation-deploy.XXXXXX.tgz)
trap 'rm -f "$ARCHIVE"' EXIT

tar -czf "$ARCHIVE" k8s scripts/deploy-k3s.sh
aws s3 cp "$ARCHIVE" "s3://$DEPLOY_BUCKET/releases/$RELEASE_ID/deploy.tgz" --region "$AWS_REGION"

PARAMETERS=$(APP_NAME="$APP_NAME" AWS_REGION="$AWS_REGION" DEPLOY_BUCKET="$DEPLOY_BUCKET" RELEASE_ID="$RELEASE_ID" API_IMAGE="$API_IMAGE" WORKER_IMAGE="$WORKER_IMAGE" WEB_IMAGE="$WEB_IMAGE" ECR_REGISTRY="$ECR_REGISTRY" python3 -c 'import base64, json, os
app_name = os.environ["APP_NAME"]
aws_region = os.environ["AWS_REGION"]
deploy_bucket = os.environ["DEPLOY_BUCKET"]
release_id = os.environ["RELEASE_ID"]
release_dir = f"/opt/{app_name}/releases/{release_id}"
script = "\n".join([
    "set -euo pipefail",
    f"mkdir -p {release_dir}",
    f"aws s3 cp s3://{deploy_bucket}/releases/{release_id}/deploy.tgz /tmp/{app_name}-deploy.tgz --region {aws_region}",
    f"tar -xzf /tmp/{app_name}-deploy.tgz -C {release_dir}",
    f"cd {release_dir}",
    "AWS_REGION={AWS_REGION} APP_NAME={APP_NAME} API_IMAGE={API_IMAGE} WORKER_IMAGE={WORKER_IMAGE} WEB_IMAGE={WEB_IMAGE} ECR_REGISTRY={ECR_REGISTRY} scripts/deploy-k3s.sh".format(**os.environ),
]) + "\n"
encoded = base64.b64encode(script.encode()).decode()
print(json.dumps({"commands": [f"printf %s {encoded} | base64 -d | bash"]}))')

COMMAND_ID=$(aws ssm send-command \
  --region "$AWS_REGION" \
  --instance-ids "$EC2_INSTANCE_ID" \
  --document-name AWS-RunShellScript \
  --parameters "$PARAMETERS" \
  --query 'Command.CommandId' \
  --output text)

for _ in $(seq 1 120); do
  STATUS=$(aws ssm get-command-invocation \
    --region "$AWS_REGION" \
    --command-id "$COMMAND_ID" \
    --instance-id "$EC2_INSTANCE_ID" \
    --query Status \
    --output text)

  case "$STATUS" in
    Success)
      aws ssm get-command-invocation --region "$AWS_REGION" --command-id "$COMMAND_ID" --instance-id "$EC2_INSTANCE_ID" --query 'StandardOutputContent' --output text
      exit 0
      ;;
    Failed|Cancelled|TimedOut)
      aws ssm get-command-invocation --region "$AWS_REGION" --command-id "$COMMAND_ID" --instance-id "$EC2_INSTANCE_ID" --query '{status:Status,stdout:StandardOutputContent,stderr:StandardErrorContent}' --output json
      exit 1
      ;;
  esac

  sleep 10
done

printf 'Timed out waiting for SSM command %s\n' "$COMMAND_ID"
exit 1
