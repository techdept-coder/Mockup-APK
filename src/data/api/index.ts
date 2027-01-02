import type { DataSource } from '../source';
import { forgotPassword, loadAccount, loadStylists, signIn, signOut, signUp } from './account';
import { addQuest, loadQuests, setQuestStatus } from './quests';
import { createAbsence, deleteAbsence, loadAbsences } from './timeOff';
import { loadDashboard, loadKpi } from './kpis';
import { loadGoals, loadPrefs, saveGoals, savePrefs } from './goals';
import { ask, deleteChat, listChats, loadChat, loadSuggestions } from './stella';

export const apiSource: DataSource = {
  signIn,
  signUp,
  signOut,
  forgotPassword,
  loadAccount,
  loadDashboard,
  loadKpi,
  loadAbsences,
  createAbsence,
  deleteAbsence,
  loadQuests,
  setQuestStatus,
  addQuest,
  loadGoals,
  saveGoals,
  loadPrefs,
  savePrefs,
  loadStylists,
  loadSuggestions,
  askStella: ask,
  listStellaChats: listChats,
  loadStellaChat: loadChat,
  deleteStellaChat: deleteChat,
};
