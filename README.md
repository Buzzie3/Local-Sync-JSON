# Local Sync JSON for ivLyrics

**한국어** · **English** · **Русский**

---

## 한국어 (Korean)

Spotify에서 곡이 수정되거나 검열(클린 버전 등)되어 기존 곡을 로컬 파일로 교체해야 할 때, 이미 만들어 둔 **ivLyrics Sync JSON** 가라오케 싱크(글자/단어 단위 타이밍)를 로컬 트랙에 그대로 연결해 주는 애드온입니다.

- LRCLIB 가사를 기반으로 동작하며, **미리 내보낸(Export) Sync JSON 파일이 있어야 작동**합니다.
- 모든 연결 데이터는 사용자의 기기(`localStorage`)에만 저장됩니다.

### 사용 방법
1. ivLyrics **마켓플레이스(Marketplace)**에서 **Local Sync JSON**을 설치합니다.
2. **설정 → 가사 제공자(Lyrics Providers)**에서 `Local Sync JSON`을 켜고 우선순위를 `LRCLIB` 위로 올립니다(또는 가사 유형 우선 모드 사용).
3. Spotify에서 로컬 트랙을 재생한 뒤 **설정 → 가사 제공자 → Local Sync JSON**에서 **Sync JSON 연결 (.json)** 버튼을 눌러 `.json` 파일을 선택합니다.

---

## English

Had a Spotify track censored or modified (changed verse/clean edit), while the original sync still works? This addon lets you attach a pre-made **ivLyrics Sync JSON** (character/word-level karaoke) to your local MP3/FLAC tracks using LRCLIB lyrics.

- Works **only with an already exported Sync JSON file** and matching LRCLIB lyrics.
- All bindings stay locally on your device (`localStorage`).

### Usage
1. Install **Local Sync JSON** from the ivLyrics Marketplace.
2. Enable `Local Sync JSON` in **Settings → Lyrics Providers** and place it above `LRCLIB`.
3. Play your local track in Spotify, go to **Settings → Lyrics Providers → Local Sync JSON**, and click **Attach Sync JSON (.json)**.

---

## Русский

Был трек в Spotify, который зацензурили или изменили (другой куплет), но старая синхронизация по буквам осталась? Этот аддон позволяет прикрепить **готовый файл ivLyrics Sync JSON** к вашему локальному треку через базу LRCLIB.

- Работает **только с уже готовым экспортированным Sync JSON** и совпадающим текстом в LRCLIB.
- Все привязки хранятся только у вас на устройстве (`localStorage`).

### Как пользоваться
1. Установите **Local Sync JSON** из маркетплейса ivLyrics.
2. Включите `Local Sync JSON` в **Настройки → Провайдеры текстов** и поднимите выше `LRCLIB`.
3. Включите локальный трек в Spotify, откройте **Настройки → Провайдеры текстов → Local Sync JSON**, нажмите **Прикрепить Sync JSON (.json)** и выберите `.json`-файл.
