import axios from "axios";
import { AuthStorage, useAuthSession } from "features/session/model";
import { PlexRequestError } from "shared/api/PlexClient";
import { MediaNotFoundError } from "../model/mediaLoadFailure";
import { getDiscoverTitle, readDiscoverTitleResponse } from "./mediaDiscover";

vi.mock("axios", async (original) => ({
  default: {
    ...(await original<typeof import("axios")>()).default,
    get: vi.fn(),
  },
}));
const guid = "plex://movie/discover-id";
const title = { ratingKey: "discover-id", type: "movie", title: "Arrival" };
const envelope = (rows: unknown[]) => ({
  MediaContainer: { size: rows.length, Metadata: rows },
});
beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  AuthStorage.saveActiveSession({
    profile: null,
    accountToken: "account-token",
    serverToken: "server-token",
  });
  useAuthSession.setState({ status: "ready", revision: 1 });
});

it("uses the profile account token, a bounded cancellable read, and only title fields", async () => {
  vi.mocked(axios.get).mockResolvedValue({
    data: envelope([
      {
        ...title,
        Media: "external streams",
        librarySectionID: 1,
        viewCount: 2,
      },
    ]),
  });
  const signal = new AbortController().signal;
  await expect(getDiscoverTitle(guid, signal)).resolves.toEqual({
    ...title,
    guid,
  });
  expect(axios.get).toHaveBeenCalledWith(
    "https://discover.provider.plex.tv/library/metadata/discover-id",
    {
      headers: { "X-Plex-Token": "account-token", Accept: "application/json" },
      signal,
      timeout: 20_000,
    },
  );
});

it.each([
  { MediaContainer: { size: 0, totalSize: 1, Metadata: [] } },
  { MediaContainer: { size: 0, Metadata: [title] } },
  { MediaContainer: { size: 1, offset: 1, Metadata: [title] } },
  { MediaContainer: { size: "1", Metadata: [title] } },
  envelope([{ ...title, ratingKey: "other" }]),
  envelope([{ ...title, type: "show" }]),
  envelope([{ ...title, guid: "plex://movie/other" }]),
  envelope([title, title]),
  { MediaContainer: {} },
  {},
])("rejects malformed or mismatched title responses (%j)", (value) => {
  expect(() => readDiscoverTitleResponse(value, guid)).toThrow("invalid");
});

it("distinguishes an explicit empty result from a failed read", async () => {
  expect(() => readDiscoverTitleResponse(envelope([]), guid)).toThrow(
    MediaNotFoundError,
  );
  vi.mocked(axios.get).mockRejectedValue(
    Object.assign(new axios.AxiosError("denied"), {
      response: { status: 403, data: {} },
    }),
  );
  await expect(getDiscoverTitle(guid)).rejects.toMatchObject({ status: 403 });
  const offline = new Error("offline");
  vi.mocked(axios.get).mockRejectedValue(offline);
  await expect(getDiscoverTitle(guid)).rejects.toThrow(
    "Plex Discover could not load",
  );
});

it("keeps transport credentials out of cached errors", async () => {
  const failure = Object.assign(new axios.AxiosError("offline"), {
    config: { headers: { "X-Plex-Token": "account-token" } },
  });
  vi.mocked(axios.get).mockRejectedValue(failure);
  const error = await getDiscoverTitle(guid).catch((error: unknown) => error);
  expect(error).toBeInstanceOf(Error);
  expect(error).not.toBe(failure);
  expect(error).not.toHaveProperty("config");
  expect(error).not.toHaveProperty("cause");
});

it("does not read invalid identifiers or missing account credentials", async () => {
  await expect(getDiscoverTitle("plex://movie/../x")).rejects.toThrow(
    MediaNotFoundError,
  );
  AuthStorage.clearActiveSession();
  await expect(getDiscoverTitle(guid)).rejects.toBeInstanceOf(PlexRequestError);
  expect(axios.get).not.toHaveBeenCalled();
});

it("rejects a late response from a previous profile session", async () => {
  vi.mocked(axios.get).mockImplementation(async () => {
    useAuthSession.setState({ revision: 2 });
    return { data: envelope([title]) };
  });
  await expect(getDiscoverTitle(guid)).rejects.toThrow("profile changed");
});

it("does not publish an aborted response even if the transport resolves it", async () => {
  const controller = new AbortController();
  vi.mocked(axios.get).mockImplementation(async () => {
    controller.abort();
    return { data: envelope([title]) };
  });
  await expect(getDiscoverTitle(guid, controller.signal)).rejects.toMatchObject(
    { name: "AbortError" },
  );
});
