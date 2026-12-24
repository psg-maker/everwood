// 자동 업데이트용 latest.json을 만든다. release.yml이 부른다.
// 사용법: node scripts/make-latest-json.mjs <설치 파일 폴더> <저장할 파일>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// minisign 형식: base64로 감싼 글의 둘째 줄이 [알고리즘 2바이트][키 ID 8바이트]…
export const keyId = (wrapped) =>
  Buffer.from(Buffer.from(wrapped, "base64").toString("utf8").split("\n")[1] ?? "", "base64").subarray(2, 10).toString("hex");

export function makeLatest({ version, pubkey, signature, notes = "", date = new Date() }) {
  if (!pubkey) throw new Error("tauri.conf.json의 plugins.updater.pubkey가 비어 있다. docs/RELEASE.md 1번을 먼저 한다");
  // 앱에 넣은 공개 키와 서명한 개인 키가 다르면, 이 버전을 설치한 사용자는 다시는 업데이트를 받을 수 없다
  if (!keyId(pubkey) || keyId(pubkey) !== keyId(signature)) throw new Error("앱의 공개 키와 서명에 쓴 개인 키가 서로 다르다");
  // 앱은 서명 안에 적힌 버전이 다르거나 없으면 업데이트를 거부한다 (requireSignedVersion)
  const signedFor = /\tversion:(\S+)/.exec(Buffer.from(signature, "base64").toString("utf8"))?.[1];
  if (signedFor !== version) throw new Error(`서명에 적힌 버전(${signedFor ?? "없음"})이 ${version}과 다르다`);
  return {
    version,
    notes,
    pub_date: date.toISOString(),
    platforms: {
      "windows-x86_64": {
        signature,
        url: `https://github.com/psg-maker/everwood-releases/releases/download/v${version}/EVERWOOD_${version}_x64-setup.exe`,
      },
    },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [dir, out] = process.argv.slice(2);
  const conf = JSON.parse(readFileSync(new URL("../app/src-tauri/tauri.conf.json", import.meta.url), "utf8"));
  const signature = readFileSync(join(dir, `EVERWOOD_${conf.version}_x64-setup.exe.sig`), "utf8").trim();
  const latest = makeLatest({ version: conf.version, pubkey: conf.plugins.updater.pubkey, signature, notes: process.env.NOTES });
  writeFileSync(out, JSON.stringify(latest, null, 2));
}
