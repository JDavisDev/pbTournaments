// The app's data functions. Supabase in production; the local dev database
// when NEXT_PUBLIC_DATA_MODE=local. Same names, arguments and results.
import { isDemoMode, isLocalMode } from './config';
import { shareReads } from './live';
import { localApi } from './localClient';
import * as remote from './remoteApi';
import { logged } from './testLog';
import { localTimeZone } from './timeZones';

const backend = (isLocalMode ? localApi : remote) as typeof remote;
// Demo and local sites log every change for the Test menu.
// Live screens share their reads (lib/live.ts).
const api = shareReads(isDemoMode ? logged(backend) : backend);

export const {
  getTournament,
  getEvents,
  getTeams,
  getCourtBoard,
  getQueue,
  getChampionshipHolds,
  getMatches,
  getStandings,
  isStaff,
  getMyOrganizations,
  getOrganizationBySlug,
  getOrganizationTournaments,
  getLiveTournaments,
  createOrganization,
  addOrganizationMember,
  createTournament,
  copyEvent,
  addMockTeams,
  addMockRosters,
  addTeamRosters,
  saveTeamRoster,
  getTeamRosters,
  saveGameScores,
  setLineup,
  setTournamentStatus,
  cancelTournament,
  deleteTournament,
  getTournamentRemoval,
  isPlatformAdmin,
  getAdminTournaments,
  adminArchiveTournament,
  adminDeleteTournament,
  getArchivedTournament,
  getRefundsDue,
  getCancelledTournament,
  setAutoAssign,
  setCourtCount,
  setCourts,
  updateTournament,
  getStripeNotices,
  resolveStripeNotice,
  getMyRegistrations,
  setTournamentImage,
  saveEvent,
  deleteEvent,
  addTeamsFromText,
  deleteTeam,
  generateMatches,
  clearMatches,
  endPoolPlay,
  setAdvancePerPool,
  setBracketSize,
  startEvent,
  finalizeEvent,
  reopenEvent,
  startBracket,
  finalizePoolPlay,
  resetBracket,
  resumePoolPlay,
  placeTeamInPool,
  swapPoolTeams,
  setTeamSeed,
  swapBracketTeams,
  checkInTeam,
  confirmOnCourt,
  reportScore,
  correctScore,
  forfeitMatch,
  requeueMatch,
  reopenMatch,
  cancelMatch,
  setCourtPaused,
  assignMatchToCourt,
  moveMatchToCourt,
  moveInQueue,
  holdMatch,
  rebuildQueue,
  assignCourtsNow,
  renameCourt,
  setCourtStream,
  setCourtChampionshipRank,
  startRegistration,
  getRegistration,
  getRegistrations,
  pairRegistrations,
  findPlayerAccount,
  addPlayerByEmail,
  getPartnerList,
  postPartnerListing,
  askPartner,
  getPartnerPost,
  removePartnerPost,
  staffRemovePartnerPost,
  setEntryPartner,
  getMatchByCode,
  confirmOnCourtByCode,
  reportScoreByCode,
  getTextLog,
  getCheckinRoster,
  getDivisionCheckin,
  getTeamRoster,
  checkInPlayer,
  setBasicCheckin,
  withdrawTeam,
  reinstateTeam,
  substitutePlayer,
  replaceTeam,
  renameTeam,
  updatePlayer,
  sendMessage,
  sendDivisionMessage,
  sendDivisionAlert,
  clearDivisionAlert,
  getDivisionEligibility,
  importDuprRatings,
  getTournamentFinance,
  getCardRefundPlan,
  refundPlayerToCard,
  getPaymentsStatus,
  connectPayments,
  getPayoutBalance,
  payOutBalance,
  deleteMyAccount,
  savePushSubscription,
  deletePushSubscription,
  sendTestPush,
  getDuprRefreshList,
  getEntryEligibility,
  getTeamMoveOptions,
  moveTeam,
  getDuprResults,
  markDuprExported,
  advanceDemo,
  getDemoInbox,
  offerWaitlistSpot,
  removeWaitlistEntry,
  getMoney,
  withdrawRegistration,
  moveRegistrationEntry,
  recordLedgerEntry,
  checkDiscountCode,
  getRegistrationAvailability,
  getDiscountCodes,
  getRegistrationQuestions,
  saveRegistrationQuestion,
  deleteRegistrationQuestion,
  getRegistrationAnswers,
  getPartnerPaidEvents,
  addDiscountCode,
  deleteDiscountCode,
  getMyRole,
  getSelfCheckin,
  setSelfCheckin,
  getSelfCheckinInfo,
  searchSelfCheckin,
  getMySelfCheckin,
  getMyTeams,
  selfCheckIn,
  mergeEvents,
  unmergeEvent,
  getEventMerges,
  getMyProfile,
  saveMyProfile,
  getMyDupr,
  disconnectMyDupr,
  getNotificationSettings,
  saveNotificationSettings,
  getMyTournaments,
  getTournamentTeam,
  addTournamentStaff,
  removeTournamentStaff,
  claimStaffInvites,
  getPlatformPricing,
  getTournamentFees,
  getListings,
  getListing,
  saveListing,
  deleteListing,
  setListingImage,
} = api;

type Created = Awaited<ReturnType<typeof remote.newTournament>>;

/** Sets a new tournament to the browser's time zone. Best effort: the default stays if it fails. */
async function setLocalZone(id: string, current?: string): Promise<string | null> {
  const zone = localTimeZone();
  if (!zone || zone === current) return null;
  try {
    await api.updateTournament(id, { time_zone: zone });
    return zone;
  } catch {
    return null;
  }
}

/** A new tournament starts in the director's own time zone, when the browser says which. */
async function inLocalZone(t: Created): Promise<Created> {
  const zone = await setLocalZone(t.id, t.time_zone);
  return zone ? { ...t, time_zone: zone } : t;
}

export const newTournament = async (...args: Parameters<typeof remote.newTournament>) => inLocalZone(await api.newTournament(...args));
export const newTeamEvent = async (...args: Parameters<typeof remote.newTeamEvent>) => inLocalZone(await api.newTeamEvent(...args));
export async function createDemoTournament(...args: Parameters<typeof remote.createDemoTournament>) {
  const id = await api.createDemoTournament(...args);
  await setLocalZone(id);
  return id;
}
