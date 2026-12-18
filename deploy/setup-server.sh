#!/usr/bin/env bash
# One-time setup for a fresh Ubuntu 24.04 server. Copy it up and run it as root:
#   scp deploy/setup-server.sh root@<server-ip>:/root/
#   ssh root@<server-ip> bash /root/setup-server.sh
# It installs Docker, adds a firewall and swap, turns on security updates and
# creates a "deploy" user that GitHub Actions signs in as.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then echo "Run as root." >&2; exit 1; fi

echo "==> Updating packages"
apt-get update -y
DEBIAN_FRONTEND=noninteractive apt-get upgrade -y
DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl ufw fail2ban unattended-upgrades

echo "==> Installing Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker

echo "==> Firewall: SSH, HTTP and HTTPS only"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

# 2 GB by default; on a 1 GB server it is what keeps a spike or a deploy from
# stopping the site. Override with SWAP_SIZE=4G bash setup-server.sh.
SWAP_SIZE="${SWAP_SIZE:-2G}"
echo "==> ${SWAP_SIZE} swap, so spikes and deploys don't run out of memory"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l "$SWAP_SIZE" /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
# Use swap only as a safety net, not for everyday work.
# Keep the file-system cache a little longer, which helps PostgreSQL on small servers.
sysctl -w vm.swappiness=10 vm.vfs_cache_pressure=50 >/dev/null
printf 'vm.swappiness=10\nvm.vfs_cache_pressure=50\n' > /etc/sysctl.d/99-nearfeeds.conf

echo "==> Automatic security updates"
dpkg-reconfigure -f noninteractive unattended-upgrades

echo "==> Docker log size limits"
mkdir -p /etc/docker
if [ ! -f /etc/docker/daemon.json ]; then
  printf '{\n  "log-driver": "json-file",\n  "log-opts": { "max-size": "10m", "max-file": "5" }\n}\n' > /etc/docker/daemon.json
  systemctl restart docker
fi

echo "==> Deploy user"
if ! id deploy >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" deploy
fi
usermod -aG docker deploy
mkdir -p /home/deploy/.ssh /home/deploy/nearfeeds/deploy
if [ -f /root/.ssh/authorized_keys ] && [ ! -f /home/deploy/.ssh/authorized_keys ]; then
  cp /root/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
fi
chmod 700 /home/deploy/.ssh
touch /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /home/deploy

echo "==> SSH: keys only, no passwords"
sed -i 's/^#\?PasswordAuthentication .*/PasswordAuthentication no/' /etc/ssh/sshd_config
sed -i 's/^#\?KbdInteractiveAuthentication .*/KbdInteractiveAuthentication no/' /etc/ssh/sshd_config
systemctl reload ssh || systemctl reload sshd

echo
echo "Done. Next: add the GitHub Actions public key to /home/deploy/.ssh/authorized_keys"
echo "and create /home/deploy/nearfeeds/deploy/.env.production (see docs/DEPLOYMENT.md)."
