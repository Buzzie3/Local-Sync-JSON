/**
 * @addon-type lyrics
 * @id local-sync-json
 * @name Local Sync JSON
 * @version 1.0.0
 * @author Buzzie3
 * @description Attach existing ivLyrics Sync JSON files to local tracks (original/uncensored versions of edited Spotify tracks).
 * @supports karaoke: true
 * @supports synced: true
 * @supports unsynced: true
 * @supportsLocalTracks: true
 */
(function IvLyricsLocalSyncJsonAddon() {
  "use strict";

  const STORAGE_KEY = "ivLyrics:local-sync-data";
  const LRCLIB_API_BASE = "https://lrclib.net/api";
  const ADDON_INFO = {
    id: "local-sync-json",
    name: "Local Sync JSON",
    author: "Buzzie3",
    description: {
      en: "Attach an existing ivLyrics Sync JSON to local tracks (e.g. uncensored or original versions of edited Spotify tracks) via LRCLIB.",
      ru: "Прикрепляет готовую синхронизацию (Sync JSON) к локальным трекам — например, к оригиналу без цензуры, если трек в Spotify изменили или зацензурили. Работает через базу LRCLIB с готовым JSON.",
      ko: "스포티파이에서 수정/검열된 곡의 원본 로컬 트랙에 기존 ivLyrics Sync JSON(글자 단위 가라오케)을 연결합니다.",
    },
    version: "1.0.0",
    supports: {
      karaoke: true,
      character: true,
      karaokeCharacter: true,
      karaokeGranularities: ["character"],
      synced: true,
      unsynced: true,
    },
    karaokeGranularities: ["character"],
    supportsLocalTracks: true,
    supportsAbortSignal: true,
    defaultEnabled: true,
  };

  function readStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || "{}";
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeStore(store) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  }

  function getSyncEntry(uri) {
    return uri ? readStore()[uri] || null : null;
  }

  function saveSyncEntry(uri, entry) {
    if (!uri || !entry) return;
    const store = readStore();
    store[uri] = entry;
    writeStore(store);
  }

  function removeSyncEntry(uri) {
    if (!uri) return;
    const store = readStore();
    delete store[uri];
    writeStore(store);
  }

  function parseSyncJson(input) {
    const parsed = typeof input === "string" ? JSON.parse(input) : input;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid JSON object");
    }
    const syncBody =
      parsed.syncData && typeof parsed.syncData === "object" && Array.isArray(parsed.syncData.lines)
        ? parsed.syncData
        : parsed;
    if (!Array.isArray(syncBody?.lines) || syncBody.lines.length === 0) {
      throw new Error("Missing sync lines in JSON");
    }
    const source = syncBody.source || parsed.source || null;
    return {
      provider: source?.provider || parsed.provider || "lrclib",
      syncType: parsed.syncType || "character",
      syncPoints: Number(parsed.syncPoints ?? 2),
      syncTypeBreakdown: parsed.syncTypeBreakdown || null,
      syncData: syncBody,
      source,
      updatedAt: Date.now(),
    };
  }

  function parseLrc(lrc) {
    if (!lrc || typeof lrc !== "string") return { synced: null, unsynced: [] };
    const synced = [];
    const unsynced = [];
    for (const rawLine of lrc.split(/\r?\n/)) {
      const match = rawLine.match(/\[(\d+):(\d+)(?:[.,](\d+))?\](.*)/);
      if (match) {
        const minutes = parseInt(match[1], 10);
        const seconds = parseInt(match[2], 10);
        const fraction = match[3] ? parseFloat("0." + match[3]) : 0;
        const startTime = Math.floor((minutes * 60 + seconds + fraction) * 1000);
        const text = match[4].trim();
        synced.push({ startTime, text });
        unsynced.push({ text });
      } else if (rawLine.trim() && !rawLine.startsWith("[")) {
        unsynced.push({ text: rawLine.trim() });
      }
    }
    return {
      synced: synced.length > 0 ? synced : null,
      unsynced,
    };
  }

  function parsePlain(plainLyrics) {
    if (!plainLyrics || typeof plainLyrics !== "string") return null;
    const lines = plainLyrics
      .split(/\r?\n/)
      .map((line) => ({ text: line.trim() }))
      .filter((line) => line.text);
    return lines.length > 0 ? lines : null;
  }

  async function lrclibFetchJson(url, signal) {
    const transport = window.IvLyricsLrclibTransport;
    const headers = {
      Accept: "application/json",
      "x-user-agent": `spicetify v${window.Spicetify?.Config?.version || "unknown"}`,
    };
    const response =
      typeof transport?.fetch === "function"
        ? await transport.fetch(url, { headers, signal }, 15000)
        : await fetch(url, { headers, signal });
    if (!response?.ok) return null;
    return await response.json();
  }

  async function fetchLrclibCandidate(syncRecord, info, signal) {
    const source = syncRecord?.syncData?.source || syncRecord?.source || {};
    const lrclibId = source.lrclibId ? String(source.lrclibId).trim() : "";
    if (lrclibId) {
      const direct = await lrclibFetchJson(`${LRCLIB_API_BASE}/get/${encodeURIComponent(lrclibId)}`, signal);
      if (direct && (direct.syncedLyrics || direct.plainLyrics)) {
        return direct;
      }
    }

    const title = String(info?.title || source.trackName || "").trim();
    const artist = String(info?.artist || source.artistName || "").trim();
    if (!title) return null;

    const params = new URLSearchParams();
    params.set("track_name", title);
    if (artist) params.set("artist_name", artist);
    const list = await lrclibFetchJson(`${LRCLIB_API_BASE}/search?${params.toString()}`, signal);
    if (Array.isArray(list) && list.length > 0) {
      const exact = lrclibId ? list.find((item) => String(item?.id) === lrclibId) : null;
      return exact || list.find((item) => item?.syncedLyrics) || list[0];
    }
    return null;
  }

  function applySyncToLrclibCandidate(uri, candidate, syncRecord, info) {
    const syncDataService = window.SyncDataService || window.LyricsService?.syncData;
    if (!syncDataService?.applySyncDataToLyrics) {
      throw new Error("SyncDataService is unavailable");
    }

    const syncSource = syncRecord?.syncData?.source || syncRecord?.source || null;
    const prefersPlain = syncSource?.preferredLyricsSource === "plain";
    const parsedSynced = candidate.syncedLyrics ? parseLrc(candidate.syncedLyrics) : { synced: null, unsynced: [] };
    const parsedUnsynced = candidate.plainLyrics ? parsePlain(candidate.plainLyrics) : parsedSynced.unsynced;

    const baseLyrics = prefersPlain
      ? (parsedUnsynced?.length ? parsedUnsynced : parsedSynced.synced)
      : (parsedSynced.synced?.length ? parsedSynced.synced : parsedUnsynced);

    if (!Array.isArray(baseLyrics) || baseLyrics.length === 0) {
      return null;
    }

    const currentLrclibId = candidate?.id != null ? String(candidate.id).trim() : (syncSource?.lrclibId || null);
    const syncProvider = syncRecord.provider || syncSource?.provider || "lrclib";
    const karaoke = syncDataService.applySyncDataToLyrics(baseLyrics, syncRecord, {
      durationMs: info?.duration || (candidate?.duration ? candidate.duration * 1000 : undefined),
      trackInfo: info,
      result: { provider: syncProvider, lrclibId: currentLrclibId },
      currentLrclibId,
    });

    if (!Array.isArray(karaoke) || karaoke.length === 0) {
      return null;
    }

    const synced = syncDataService.convertKaraokeToSynced?.(karaoke) || parsedSynced.synced;
    const result = {
      uri,
      provider: ADDON_INFO.id,
      karaoke,
      karaokeSource: "sync-data",
      karaokeGranularity: "character",
      synced,
      unsynced: parsedUnsynced || null,
      syncDataApplied: true,
      syncDataProvider: syncProvider,
      syncType: syncRecord.syncType || "character",
      syncPoints: Number(syncRecord.syncPoints ?? 2),
      syncTypeBreakdown: syncRecord.syncTypeBreakdown || null,
      lrclibId: currentLrclibId,
      error: null,
    };
    if (syncRecord.contributors || syncRecord.syncData?.contributors) {
      result.contributors = syncRecord.contributors || syncRecord.syncData.contributors;
    }
    return result;
  }

  async function invalidateTrackAndReload(uri) {
    if (!uri) return;
    const lyricsService = window.LyricsService;
    try {
      await lyricsService?.clearTrackCache?.(`local-uri:${uri}`);
      await lyricsService?.clearTrackCache?.(uri);
    } catch {}
    try {
      lyricsService?.clearLyricsSnapshot?.(uri);
      lyricsService?.refreshLyricsProviderSelection?.();
      window.reloadLyrics?.(true, uri);
      window.dispatchEvent(new CustomEvent("ivLyrics:local-lyrics-updated", { detail: { trackUri: uri } }));
    } catch {}
  }

  function getCurrentTrack() {
    const item = window.Spicetify?.Player?.data?.item;
    if (!item?.uri) return null;
    return {
      uri: item.uri,
      title: item.name || item.metadata?.title || "Unknown Track",
      artist: item.artists?.map((a) => a.name).join(", ") || item.metadata?.artist_name || "",
      duration: item.duration?.milliseconds || Number(item.metadata?.duration || 0),
      isLocal: !window.LyricsService?.extractTrackId?.(item.uri),
    };
  }

  function getUiLocale() {
    const lang = String(
      window.I18n?.getCurrentLanguage?.() ||
      localStorage.getItem("ivLyrics:visual:language") ||
      window.Spicetify?.Locale?.getLocale?.() ||
      "en"
    ).toLowerCase();
    if (lang.startsWith("ru")) return "ru";
    if (lang.startsWith("ko")) return "ko";
    return "en";
  }

  const UI_TEXT = {
    ru: {
      checking: "Проверка JSON и поиск текста в LRCLIB...",
      notFound: "Ошибка: подходящий текст в LRCLIB не найден.",
      mismatch: "Ошибка: строки JSON не совпадают с текстом в LRCLIB.",
      attachedOk: (title) => `Готово! Прикреплено к «${title}». Если текст не обновился — переключите или перезагрузите трек.`,
      errorPrefix: (msg) => `Ошибка: ${msg || "неверный формат JSON"}`,
      deleted: "Привязка удалена.",
      noTrack: "Трек не воспроизводится",
      attachedStatus: "JSON синхронизация уже прикреплена к этому треку.",
      notAttachedStatus: "JSON синхронизация не прикреплена.",
      playHint: "Включите локальный трек в Spotify, чтобы прикрепить готовый Sync JSON.",
      loading: "Загрузка...",
      replaceBtn: "Заменить Sync JSON (.json)",
      attachBtn: "Прикрепить Sync JSON (.json)",
      deleteCurrentBtn: "Удалить для текущего",
      listHeader: (count) => `Прикреплённые треки (${count}):`,
      deleteBtn: "Удалить",
    },
    ko: {
      checking: "JSON 확인 및 LRCLIB 가사 검색 중...",
      notFound: "오류: LRCLIB에서 일치하는 가사를 찾지 못했습니다.",
      mismatch: "오류: JSON 줄 구성이 LRCLIB 가사와 일치하지 않습니다.",
      attachedOk: (title) => `완료! "${title}"에 연결되었습니다. 반영되지 않으면 트랙을 다시 재생해 주세요.`,
      errorPrefix: (msg) => `오류: ${msg || "올바르지 않은 JSON 형식"}`,
      deleted: "연결이 삭제되었습니다.",
      noTrack: "재생 중인 트랙이 없습니다",
      attachedStatus: "이 트랙에 Sync JSON이 연결되어 있습니다.",
      notAttachedStatus: "연결된 Sync JSON이 없습니다.",
      playHint: "로컬 트랙을 재생한 뒤 준비된 Sync JSON 파일을 연결하세요.",
      loading: "불러오는 중...",
      replaceBtn: "Sync JSON 교체 (.json)",
      attachBtn: "Sync JSON 연결 (.json)",
      deleteCurrentBtn: "현재 트랙 연결 해제",
      listHeader: (count) => `연결된 트랙 (${count}):`,
      deleteBtn: "삭제",
    },
    en: {
      checking: "Checking JSON and searching LRCLIB lyrics...",
      notFound: "Error: matching lyrics not found on LRCLIB.",
      mismatch: "Error: JSON lines do not match the LRCLIB lyrics.",
      attachedOk: (title) => `Done! Attached to "${title}". Restart or switch the track if it does not refresh.`,
      errorPrefix: (msg) => `Error: ${msg || "invalid JSON format"}`,
      deleted: "Attachment removed.",
      noTrack: "No track playing",
      attachedStatus: "Sync JSON is attached to this track.",
      notAttachedStatus: "No Sync JSON attached.",
      playHint: "Play a local track in Spotify to attach a pre-made Sync JSON file.",
      loading: "Loading...",
      replaceBtn: "Replace Sync JSON (.json)",
      attachBtn: "Attach Sync JSON (.json)",
      deleteCurrentBtn: "Remove for current",
      listHeader: (count) => `Attached tracks (${count}):`,
      deleteBtn: "Delete",
    },
  };

  const Addon = {
    ...ADDON_INFO,

    async getLyrics(info, { signal } = {}) {
      const uri = info?.uri;
      if (!uri) return { uri, error: "Missing track URI" };

      const syncRecord = getSyncEntry(uri);
      if (!syncRecord) {
        return { uri, error: "No local Sync JSON attached for this track" };
      }

      const candidate = await fetchLrclibCandidate(syncRecord, info, signal);
      if (signal?.aborted) return { uri, error: "Aborted" };
      if (!candidate) {
        return { uri, error: "Matching LRCLIB lyrics not found" };
      }

      const result = applySyncToLrclibCandidate(uri, candidate, syncRecord, info);
      if (!result) {
        return { uri, error: "Sync JSON does not match LRCLIB lyrics" };
      }
      return result;
    },

    getSettingsUI() {
      const React = window.Spicetify?.React;
      if (!React) return () => null;
      const { useState, useEffect } = React;

      return function LocalSyncJsonSettings() {
        const t = UI_TEXT[getUiLocale()] || UI_TEXT.en;
        const [entries, setEntries] = useState(() => readStore());
        const [track, setTrack] = useState(() => getCurrentTrack());
        const [status, setStatus] = useState("");
        const [busy, setBusy] = useState(false);

        const refresh = () => {
          setEntries(readStore());
          setTrack(getCurrentTrack());
        };

        useEffect(() => {
          const onSongChange = () => setTrack(getCurrentTrack());
          window.Spicetify?.Player?.addEventListener?.("songchange", onSongChange);
          return () => window.Spicetify?.Player?.removeEventListener?.("songchange", onSongChange);
        }, []);

        const handlePickJson = () => {
          if (!track?.uri || busy) return;
          const input = document.createElement("input");
          input.type = "file";
          input.accept = ".json,application/json";
          input.onchange = async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            setBusy(true);
            setStatus(t.checking);
            try {
              const text = await file.text();
              const syncRecord = parseSyncJson(text);
              const candidate = await fetchLrclibCandidate(syncRecord, track);
              if (!candidate) {
                setStatus(t.notFound);
                return;
              }
              const applied = applySyncToLrclibCandidate(track.uri, candidate, syncRecord, track);
              if (!applied) {
                setStatus(t.mismatch);
                return;
              }
              saveSyncEntry(track.uri, {
                ...syncRecord,
                trackTitle: track.title,
                trackArtist: track.artist,
              });
              await invalidateTrackAndReload(track.uri);
              refresh();
              setStatus(t.attachedOk(track.title));
            } catch (error) {
              setStatus(t.errorPrefix(error?.message));
            } finally {
              setBusy(false);
              event.target.value = "";
            }
          };
          input.click();
        };

        const handleDelete = async (uri) => {
          removeSyncEntry(uri);
          await invalidateTrackAndReload(uri);
          refresh();
          setStatus(t.deleted);
        };

        const entryList = Object.entries(entries);
        const currentAttached = track?.uri ? Boolean(entries[track.uri]) : false;

        return React.createElement(
          "div",
          { className: "ai-addon-settings local-sync-json-settings", style: { display: "flex", flexDirection: "column", gap: "12px" } },
          React.createElement(
            "div",
            { style: { padding: "10px 12px", borderRadius: "8px", background: "rgba(255,255,255,0.05)" } },
            React.createElement(
              "div",
              { style: { fontWeight: 600, marginBottom: "4px" } },
              track ? `${track.title}${track.artist ? ` — ${track.artist}` : ""}` : t.noTrack
            ),
            React.createElement(
              "div",
              { style: { fontSize: "12px", opacity: 0.75, marginBottom: "10px" } },
              track
                ? (currentAttached ? t.attachedStatus : t.notAttachedStatus)
                : t.playHint
            ),
            React.createElement(
              "div",
              { style: { display: "flex", gap: "8px", flexWrap: "wrap" } },
              React.createElement(
                "button",
                {
                  type: "button",
                  className: "ivlyrics-btn",
                  disabled: !track?.uri || busy,
                  onClick: handlePickJson,
                  style: { padding: "6px 12px", borderRadius: "6px", cursor: track?.uri && !busy ? "pointer" : "not-allowed" },
                },
                busy ? t.loading : (currentAttached ? t.replaceBtn : t.attachBtn)
              ),
              currentAttached && React.createElement(
                "button",
                {
                  type: "button",
                  className: "ivlyrics-btn",
                  disabled: busy,
                  onClick: () => handleDelete(track.uri),
                  style: { padding: "6px 12px", borderRadius: "6px", cursor: "pointer" },
                },
                t.deleteCurrentBtn
              )
            ),
            status && React.createElement("div", { style: { fontSize: "12px", marginTop: "8px", opacity: 0.9 } }, status)
          ),
          entryList.length > 0 && React.createElement(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: "6px" } },
            React.createElement("div", { style: { fontSize: "12px", fontWeight: 600, opacity: 0.8 } }, t.listHeader(entryList.length)),
            entryList.map(([uri, item]) =>
              React.createElement(
                "div",
                {
                  key: uri,
                  style: {
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                    padding: "6px 10px",
                    borderRadius: "6px",
                    background: "rgba(255,255,255,0.03)",
                    fontSize: "12px",
                  },
                },
                React.createElement(
                  "span",
                  { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
                  item?.trackTitle || item?.source?.trackName || uri
                ),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    onClick: () => handleDelete(uri),
                    style: { padding: "3px 8px", borderRadius: "4px", cursor: "pointer", flexShrink: 0 },
                  },
                  t.deleteBtn
                )
              )
            )
          )
        );
      };
    },
  };

  function registerWhenReady(attempt = 0) {
    const manager =
      window.LyricsAddonManager ||
      window[Symbol.for("ivLyrics.runtimeServices")]?.get?.("LyricsAddonManager");
    if (manager?.register) {
      if (!manager.getAddon?.(ADDON_INFO.id)) {
        manager.register(Addon);
      }
      return;
    }
    if (attempt < 100) {
      setTimeout(() => registerWhenReady(attempt + 1), 200);
    }
  }

  registerWhenReady(0);
})();
