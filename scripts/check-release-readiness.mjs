import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const read = path => readFileSync(resolve(root, path), 'utf8');
const errors = [];
const warnings = [];

const pkg = JSON.parse(read('package.json'));
const tauri = JSON.parse(read('src-tauri/tauri.conf.json'));
const manifest = JSON.parse(read('updates/manifest.example.json'));
const cargo = read('src-tauri/Cargo.toml');
const workflow = read('.github/workflows/build-windows.yml');
const capabilities = JSON.parse(read('src-tauri/capabilities/default.json'));

if (pkg.version !== tauri.version) errors.push(`Версии package.json (${pkg.version}) и Tauri (${tauri.version}) различаются.`);
if (!cargo.includes(`version = \"${pkg.version}\"`)) errors.push(`Версия Cargo.toml не совпадает с ${pkg.version}.`);
if (manifest.version !== pkg.version) errors.push(`Версия примера манифеста (${manifest.version}) не совпадает с ${pkg.version}.`);
if (!tauri.bundle?.targets?.includes('nsis')) errors.push('В Tauri не включена цель сборки NSIS.');
if (!capabilities.permissions?.includes('sql:allow-execute') || !capabilities.permissions?.includes('sql:allow-select')) errors.push('Не настроены разрешения SQLite.');
for (const path of ['src-tauri/icons/icon.ico', 'src-tauri/icons/icon.png', 'src-tauri/icons/32x32.png', 'src-tauri/icons/128x128.png', 'src-tauri/icons/256x256.png', '.github/workflows/build-windows.yml', 'public/media/README.txt']) {
  if (!existsSync(resolve(root, path))) errors.push(`Отсутствует обязательный файл: ${path}`);
}
for (const required of ['choco install nsis', 'npm run test:core', 'npm run tauri:build', 'actions/upload-artifact@v4']) {
  if (!workflow.includes(required)) errors.push(`Windows workflow не содержит шаг: ${required}`);
}
if (!existsSync(resolve(root, 'package-lock.json'))) warnings.push('package-lock.json отсутствует: CI устанавливает версии по диапазонам package.json, сборка не полностью зафиксирована.');
if (!existsSync(resolve(root, 'src-tauri/target/release/bundle/nsis'))) warnings.push('Готовый NSIS EXE ещё не найден; его можно получить только после Windows-сборки.');
if (existsSync(resolve(root, 'public/media'))) {
  const mediaReadme = read('public/media/README.txt');
  if (mediaReadme.trim()) warnings.push('Папка public/media пока содержит только инструкцию: игровые иллюстрации и голосовые файлы не включены.');
}

console.log(`Проверка подготовки к сборке · версия ${pkg.version}`);
if (errors.length) {
  console.error('Ошибки:');
  for (const item of errors) console.error(`- ${item}`);
  process.exitCode = 1;
} else console.log('Критические конфигурационные проверки пройдены.');
if (warnings.length) {
  console.log('Предупреждения:');
  for (const item of warnings) console.log(`- ${item}`);
}
