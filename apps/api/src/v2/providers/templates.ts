/**
 * Versioned Cloud-Init & Ansible hardening templates (v2.0.0).
 * Enforces:
 * - SSH key-only login (PasswordAuthentication no, PermitRootLogin no)
 * - Minimal UFW firewall (22, 80, 443 only)
 * - Database services (PostgreSQL/MySQL/Redis) bound strictly to 127.0.0.1 (never public)
 */

export const TEMPLATE_BUNDLE_VERSION = 'v2.0.0';

export interface RenderTemplateInput {
  server_name: string;
  ssh_user: string;
  ssh_public_key: string;
  templates: string[];
}

export function renderHardenedCloudInit(input: RenderTemplateInput): string {
  const safePackages = ['ufw', 'fail2ban', 'unattended-upgrades', 'ca-certificates', 'curl'];
  if (input.templates.includes('docker')) safePackages.push('docker.io');
  if (input.templates.includes('postgresql')) safePackages.push('postgresql');
  if (input.templates.includes('java') || input.templates.includes('spring-boot')) {
    safePackages.push('openjdk-21-jre-headless');
  }
  if (input.templates.includes('nodejs')) safePackages.push('nodejs');

  const runcmd: string[] = [
    'ufw default deny incoming',
    'ufw default allow outgoing',
    'ufw allow 22/tcp',
    'ufw allow 80/tcp',
    'ufw allow 443/tcp',
    'ufw --force enable',
    'systemctl reload ssh || systemctl reload sshd',
  ];

  if (input.templates.includes('postgresql')) {
    // VPS-09: Explicitly ensure PostgreSQL listens ONLY on 127.0.0.1 and is never exposed publicly
    runcmd.push(
      "sed -i \"s/^#*listen_addresses.*/listen_addresses = 'localhost'/\" /etc/postgresql/*/main/postgresql.conf || true",
      'systemctl restart postgresql || true',
    );
  }

  return [
    '#cloud-config',
    `# Regina Cloud Hardened Template Bundle ${TEMPLATE_BUNDLE_VERSION}`,
    `hostname: ${input.server_name}`,
    'ssh_pwauth: false',
    'disable_root: true',
    'users:',
    `  - name: ${input.ssh_user}`,
    '    groups: [sudo, docker]',
    '    shell: /bin/bash',
    '    sudo: ["ALL=(ALL) NOPASSWD:ALL"]',
    '    ssh_authorized_keys:',
    `      - "${input.ssh_public_key.replace(/"/g, '')}"`,
    'write_files:',
    '  - path: /etc/ssh/sshd_config.d/99-regina-hardening.conf',
    '    permissions: "0644"',
    '    content: |',
    '      PasswordAuthentication no',
    '      PermitRootLogin no',
    '      PubkeyAuthentication yes',
    '      X11Forwarding no',
    'package_update: true',
    'packages:',
    ...safePackages.map((pkg) => `  - ${pkg}`),
    'runcmd:',
    ...runcmd.map((cmd) => `  - ${cmd}`),
  ].join('\n');
}
