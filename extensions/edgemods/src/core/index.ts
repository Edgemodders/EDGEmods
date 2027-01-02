// The extension's core: no VS Code imports, so the MCP server (R4d) and the tests use it as it is.
export { authorizeUrl, challengeOf, exchangeCode, pkce, refreshTokens, revokeToken, SignedOutError, type AuthInfo, type Fetch, type Method, type Tokens } from './auth.js';
export {
  Api, ApiError, BAND_WORDS, imagePath, MIN_REVIEWS, MOD_TABS, REPORT_REASONS, scoreWords, siteOf, SORTS,
  type Band, type Card, type Me, type ModInfo, type ModPage, type ModRelease, type ModTab, type Plan, type PlanFile, type PlanMod, type ReportReason, type SearchQuery, type SearchResult, type Sort,
} from './api.js';
export {
  carryOut, choicesOf, defaultFiles, describe, failureWords, prepare, requiresOf, safeName, sortOut,
  type ChooseFiles, type Deck, type DeckInstalled, type DeckItem, type DeckMod, type DeckResult, type Done, type InstallRequest, type Prepared, type Sorted, type Stopped,
} from './install.js';
export { installLink, installUri, parseInstallPath, parseLink, publishUri, type InstallLink } from './links.js';
export { addLine, connect, entryFor, entryText, findAssistants, pluginWith, removeLines, SERVER, spotsOf, stateOf, titled, withCommands, type Assistant, type Outcome, type Run, type Runner } from './connect.js';
export { EDGEDB_SCOPE, PASS_MARGIN_MS, PassKeeper, type EdgedbPass } from './edgedb.js';
export { pageLink, type PageLink } from './pagelinks.js';
export { findArchives, githubRepoOf, ignoresRaw, PublishClient, publishRemote, type DraftFile, type DraftRequirement, type DraftView, type PublishRepo, type PublishStatus, type ReleaseFile } from './publish.js';
export { bytes, htmlText, installPlan, INSTRUCTIONS, modInfo, modReviews, modsNews, modsTrending, requestInstall, requestPublish, searchMods, type ToolResult } from './tools.js';
export { EDITOR_SCHEMES, Session, SIGN_IN_WAIT_MS, type Account, type SecretStore } from './session.js';
export { askBroker, BrokerError, brokerFile, startBroker, type BrokerAnswer, type BrokerHandler, type BrokerInfo } from './broker.js';
export { checkRepos, detailsFields, draftSummary, editFields, editQuestion, filesFields, localFiles, pictureFiles, placePictures, prepareQuestion, publishQuestion, requirementsFields, type AssistDetails, type AssistFile, type AssistRepo, type EditView, type LocalFile, type PageEdit } from './assistpublish.js';
export {
  describeProject, findCard, guessType, ignoreBlock, licenseOf, listFiles, missingRules, modIdFrom, modNameFrom, packInfo, packIsStale, PACKAGING, quickFill, readProject,
  readProjectFile, repoDefaults, rulesFor, summaryFromReadme, zipName, zipPacked, type DetailsLike, type PackagingRule, type PackInfo, type ProjectFacts, type RedcodeProject,
} from './project.js';
export { USERNAME_PATTERN, USERNAME_RULE } from './usernames.js';
export { emptySearch, filterKeeps, filterWords, headerMarks, likedKeeps, searchOn, TYPE_WORDS, type SearchState } from './viewstate.js';
