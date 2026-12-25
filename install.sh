#!/usr/bin/env bash
# ============================================================
# 卡券货源导航站 · 一键安装脚本 (Linux)
# 项目主页：https://www.4g6.cn/
# 源码仓库：https://github.com/qhy321/kaquan-nav
#
# 用法：
#   curl -fsSL https://raw.githubusercontent.com/qhy321/kaquan-nav/main/install.sh | sudo bash
#   或：sudo bash install.sh --dir /opt/kaquan-nav --port 3000 --domain www.4g6.cn
# ============================================================
set -euo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; BLUE='\033[0;34m'; NC='\033[0m'
info()  { echo -e "${BLUE}[INFO]${NC} $*"; }
ok()    { echo -e "${GREEN}[ OK ]${NC} $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC} $*"; }
die()   { echo -e "${RED}[FAIL]${NC} $*" >&2; exit 1; }

INSTALL_DIR="/opt/kaquan-nav"
PORT="3000"
DOMAIN=""
REPO="https://github.com/qhy321/kaquan-nav.git"
ADMIN_USER="admin"
ADMIN_PASSWORD=""
SKIP_NGINX=0
NODE_VER="v22.14.0"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dir)           INSTALL_DIR="$2"; shift 2 ;;
    --port)          PORT="$2"; shift 2 ;;
    --domain)        DOMAIN="$2"; shift 2 ;;
    --repo)          REPO="$2"; shift 2 ;;
    --admin-user)    ADMIN_USER="$2"; shift 2 ;;
    --admin-password) ADMIN_PASSWORD="$2"; shift 2 ;;
    --skip-nginx)    SKIP_NGINX=1; shift ;;
    -h|--help)
      echo "用法: sudo bash install.sh [选项]"
      echo "  --dir DIR            安装目录，默认 /opt/kaquan-nav"
      echo "  --port PORT          监听端口，默认 3000"
      echo "  --domain DOMAIN      绑定域名并自动生成 Nginx 反代（可选）"
      echo "  --repo URL           源码仓库，默认 ${REPO}"
      echo "  --admin-user USER    后台账号，默认 admin"
      echo "  --admin-password PWD 后台密码，默认随机生成"
      echo "  --skip-nginx         不配置 Nginx"
      exit 0 ;;
    *) die "未知参数: $1（用 --help 查看用法）" ;;
  esac
done

[[ $EUID -eq 0 ]] || die "请使用 root 运行：sudo bash install.sh"
command -v curl >/dev/null || die "缺少 curl，请先安装"
command -v tar  >/dev/null || die "缺少 tar，请先安装"

# ---------- 1. 安装 Node.js >= 22.5 ----------
need_node=0
if command -v node >/dev/null 2>&1; then
  major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
  if (( major < 22 )); then need_node=1; warn "已有 Node.js $(node -v) 版本过低，将升级到 $NODE_VER"; fi
else
  need_node=1
fi

install_node_tarball() {
  local mirror="$1" arch pkg
  case "$(uname -m)" in
    x86_64)  arch="x64" ;;
    aarch64|arm64) arch="arm64" ;;
    *) die "不支持的 CPU 架构: $(uname -m)" ;;
  esac
  pkg="node-${NODE_VER}-linux-${arch}.tar.xz"
  info "下载 Node.js ${NODE_VER} (${mirror}) ..."
  curl -fsSL --connect-timeout 15 --max-time 180 "${mirror}/${NODE_VER}/${pkg}" -o "/tmp/${pkg}" \
    || return 1
  tar -xJf "/tmp/${pkg}" -C /usr/local --strip-components=1
  rm -f "/tmp/${pkg}"
}

if (( need_node )); then
  install_node_tarball "https://nodejs.org/dist" || install_node_tarball "https://npmmirror.com/mirrors/node" || die "Node.js 下载失败，请手动安装 Node.js >= 22.5"
  ok "Node.js 已安装：$(node -v)"
else
  ok "Node.js 已满足要求：$(node -v)"
fi

# ---------- 2. 获取源码 ----------
if [[ -d "${INSTALL_DIR}/.git" ]]; then
  info "更新已有源码：${INSTALL_DIR}"
  git -C "$INSTALL_DIR" pull --ff-only || warn "git pull 失败，继续使用现有代码"
else
  command -v git >/dev/null || { info "安装 git ..."; (command -v dnf >/dev/null && dnf install -y -q git) || (command -v yum >/dev/null && yum install -y -q git) || (command -v apt-get >/dev/null && DEBIAN_FRONTEND=noninteractive apt-get install -y -q git); }
  info "克隆源码到 ${INSTALL_DIR} ..."
  rm -rf "$INSTALL_DIR"
  git clone --depth 1 "$REPO" "$INSTALL_DIR"
fi
cd "$INSTALL_DIR"

# ---------- 3. 安装依赖 ----------
info "安装 Node 依赖 ..."
npm ci --omit=dev --no-audit --no-fund || npm install --omit=dev --no-audit --no-fund
ok "依赖安装完成"

# ---------- 4. 生成运行配置 ----------
ENV_FILE="/etc/kaquan-nav.env"
if [[ -z "$ADMIN_PASSWORD" ]]; then
  if [[ -f "$ENV_FILE" ]] && grep -q '^ADMIN_PASSWORD=' "$ENV_FILE"; then
    ADMIN_PASSWORD=$(grep '^ADMIN_PASSWORD=' "$ENV_FILE" | tail -1 | cut -d= -f2-)
  else
    ADMIN_PASSWORD=$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 16)
  fi
fi
cat > "$ENV_FILE" <<EOF
# 卡券货源导航站运行配置（请勿外传）
PORT=${PORT}
ADMIN_USER=${ADMIN_USER}
ADMIN_PASSWORD=${ADMIN_PASSWORD}
# 可选：百度站长推送 token
# BAIDU_PUSH_TOKEN=
# 可选：PostgreSQL 连接串（不填则使用本地 SQLite）
# DATABASE_URL=
# 可选：GitHub PAT（用于数据库自动同步回仓库，注意公开仓库会暴露业务数据）
# GITHUB_PUSH_TOKEN=
EOF
chmod 600 "$ENV_FILE"
ok "运行环境配置已写入 ${ENV_FILE}（权限 600）"

# ---------- 5. 配置 systemd 服务 ----------
SERVICE="/etc/systemd/system/kaquan-nav.service"
cat > "$SERVICE" <<EOF
[Unit]
Description=Kaquan Nav (www.4g6.cn)
After=network.target

[Service]
Type=simple
WorkingDirectory=${INSTALL_DIR}
EnvironmentFile=${ENV_FILE}
ExecStart=/usr/local/bin/node src/server.js
Restart=always
RestartSec=5
LimitNOFILE=65535
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF
if [[ "$(node -p 'process.execPath')" != "/usr/local/bin/node" ]]; then
  sed -i "s|ExecStart=.*|ExecStart=$(command -v node) src/server.js|" "$SERVICE"
fi
systemctl daemon-reload
systemctl enable --now kaquan-nav
systemctl restart kaquan-nav
sleep 1
systemctl is-active --quiet kaquan-nav || { journalctl -u kaquan-nav -n 30 --no-pager; die "服务启动失败"; }
ok "服务已启动：systemctl status kaquan-nav"

# ---------- 6. 可选：配置 Nginx 反向代理 ----------
if [[ -n "$DOMAIN" && $SKIP_NGINX -eq 0 ]]; then
  if ! command -v nginx >/dev/null 2>&1; then
    info "安装 nginx ..."
    (command -v dnf >/dev/null && dnf install -y -q nginx) || (command -v yum >/dev/null && yum install -y -q nginx) || (command -v apt-get >/dev/null && DEBIAN_FRONTEND=noninteractive apt-get install -y -q nginx) || warn "nginx 安装失败，请手动配置反代"
  fi
  if command -v nginx >/dev/null 2>&1; then
    NGX_CONF="/etc/nginx/conf.d/${DOMAIN}.conf"
    mkdir -p /etc/nginx/conf.d
    cat > "$NGX_CONF" <<EOF
server {
    listen 80;
    server_name ${DOMAIN};
    client_max_body_size 10m;
    location / {
        proxy_pass http://127.0.0.1:${PORT};
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
    nginx -t && systemctl enable --now nginx && systemctl reload nginx || die "nginx 配置校验失败"
    ok "Nginx 反代已配置：${NGX_CONF}（可用 certbot --nginx -d ${DOMAIN} 申请 HTTPS）"
  fi
fi

echo ""
echo "============================================================"
ok "安装完成！"
echo "  源码目录 : ${INSTALL_DIR}"
echo "  访问地址 : http://127.0.0.1:${PORT}"
[[ -n "$DOMAIN" ]] && echo "  绑定域名 : http://${DOMAIN}"
echo "  管理后台 : http://127.0.0.1:${PORT}/admin.html"
echo "  管理员   : ${ADMIN_USER} / ${ADMIN_PASSWORD}"
echo "  配置文件 : ${ENV_FILE}"
echo "  常用命令 : systemctl {start|stop|restart|status} kaquan-nav"
echo "  日志查看 : journalctl -u kaquan-nav -f"
echo "============================================================"
