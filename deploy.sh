#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${APP_DIR:-$SCRIPT_DIR}"

echo "=== DIANZI (点子框架) 部署脚本 ==="

if [ -z "${POSTGRES_PASSWORD:-}" ]; then
    echo "请先设置 POSTGRES_PASSWORD 环境变量"
    exit 1
fi

if [ -z "${JWT_SECRET:-}" ]; then
    echo "请先设置 JWT_SECRET 环境变量"
    exit 1
fi

export DATABASE_URL="${DATABASE_URL:-postgres://postgres:${POSTGRES_PASSWORD}@db:5432/dianzi}"

cd "$APP_DIR"

echo "启动 Docker Compose 服务..."
docker compose up -d --build

echo "等待数据库就绪..."
for _ in $(seq 1 30); do
    if docker compose exec -T db pg_isready -U postgres -d dianzi >/dev/null 2>&1; then
        break
    fi
    sleep 1
done

echo "推送数据库 schema..."
docker compose exec -T app pnpm db:push --force || echo "Schema push 需要手动执行"

HOST_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || echo 'localhost')"
echo "=== 部署完成 ==="
echo "框架前台应用: http://${HOST_IP}:3001"
echo "框架控制台:   http://${HOST_IP}:3002"
echo "框架展示页:   http://${HOST_IP}:3003"
echo "API 健康检查: http://${HOST_IP}:4000/api/health"
