#!/usr/bin/env bash
set -euo pipefail

APP_NAME=${APP_NAME:-content-validation}
NAMESPACE=${NAMESPACE:-media}
AWS_REGION=${AWS_REGION:-ap-south-1}
API_IMAGE=${API_IMAGE:?API_IMAGE is required}
WORKER_IMAGE=${WORKER_IMAGE:?WORKER_IMAGE is required}
WEB_IMAGE=${WEB_IMAGE:?WEB_IMAGE is required}
ECR_REGISTRY=${ECR_REGISTRY:-${API_IMAGE%%/*}}

parameter() {
  aws ssm get-parameter \
    --region "$AWS_REGION" \
    --name "/$APP_NAME/prod/$1" \
    --with-decryption \
    --query 'Parameter.Value' \
    --output text
}

kubectl apply -f k8s/namespace.yaml

kubectl -n "$NAMESPACE" create secret docker-registry ecr-registry \
  --docker-server="$ECR_REGISTRY" \
  --docker-username=AWS \
  --docker-password="$(aws ecr get-login-password --region "$AWS_REGION")" \
  --dry-run=client \
  -o yaml | kubectl apply -f -

kubectl -n "$NAMESPACE" create secret generic media-secrets \
  --from-literal=DATABASE_URL="$(parameter DATABASE_URL)" \
  --from-literal=JWT_ACCESS_SECRET="$(parameter JWT_ACCESS_SECRET)" \
  --from-literal=S3_ACCESS_KEY_ID="$(parameter S3_ACCESS_KEY_ID)" \
  --from-literal=S3_SECRET_ACCESS_KEY="$(parameter S3_SECRET_ACCESS_KEY)" \
  --from-literal=HUGGINGFACE_API_TOKEN="$(parameter HUGGINGFACE_API_TOKEN)" \
  --from-literal=GOOGLE_VISION_API_KEY="$(parameter GOOGLE_VISION_API_KEY)" \
  --dry-run=client \
  -o yaml | kubectl apply -f -

kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/redis.yaml
kubectl -n "$NAMESPACE" rollout status deployment/redis --timeout=180s

kubectl -n "$NAMESPACE" delete job media-migrations --ignore-not-found
API_IMAGE="$API_IMAGE" python3 -c 'import os, pathlib; print(pathlib.Path("k8s/migration-job.yaml").read_text().replace("__API_IMAGE__", os.environ["API_IMAGE"]))' | kubectl apply -f -
if ! kubectl -n "$NAMESPACE" wait --for=condition=complete job/media-migrations --timeout=300s; then
  kubectl -n "$NAMESPACE" logs job/media-migrations
  exit 1
fi

kubectl apply -f k8s/api.yaml
kubectl apply -f k8s/worker.yaml
kubectl apply -f k8s/web.yaml
kubectl apply -f k8s/ingress.yaml
kubectl apply -f k8s/hpa.yaml

kubectl -n "$NAMESPACE" set image deployment/api api="$API_IMAGE"
kubectl -n "$NAMESPACE" set image deployment/worker worker="$WORKER_IMAGE"
kubectl -n "$NAMESPACE" set image deployment/web web="$WEB_IMAGE"

kubectl -n "$NAMESPACE" rollout restart deployment/api deployment/worker

kubectl -n "$NAMESPACE" rollout status deployment/api --timeout=300s
kubectl -n "$NAMESPACE" rollout status deployment/worker --timeout=300s
kubectl -n "$NAMESPACE" rollout status deployment/web --timeout=300s

for attempt in $(seq 1 12); do
  if curl --fail --silent --show-error http://127.0.0.1/api/health; then
    break
  fi

  if [ "$attempt" = "12" ]; then
    exit 1
  fi

  sleep 5
done
printf '\nDeployment complete.\n'
