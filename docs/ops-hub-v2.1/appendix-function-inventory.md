# Appendix A — Server function inventory (baseline build 2026-12-15-guide74, published-system/)

Generated from source on 2026-12-20. Public = callable via google.script.run (no trailing underscore).

## AppUpdate.js

| Line | Function | Public |
|---|---|---|
| 43 | `getAppBuildInfo` | yes |
| 55 | `getTabTodoCounts` | yes |
| 111 | `todoBadgeClear_` |  |

## DayLock.js

| Line | Function | Public |
|---|---|---|
| 24 | `dayLockKey_` |  |
| 34 | `dayLockRead_` |  |
| 42 | `dayLockWrite_` |  |
| 49 | `dayLockAssertOpen_` |  |
| 59 | `dayLockTotals_` |  |
| 75 | `dayLockProtect_` |  |
| 97 | `getDayLockStatus` | yes |
| 142 | `featClosedDayOf_` |  |
| 148 | `approveAndLockDays` | yes |
| 198 | `unlockDay` | yes |
| 227 | `featPrevMonthSheet_` |  |
| 239 | `getMonthComparison` | yes |
| 327 | `restoreBackupFile_` |  |
| 340 | `listBackupSheets` | yes |
| 369 | `restoreSheetFromBackup` | yes |

## Features.js

| Line | Function | Public |
|---|---|---|
| 43 | `featRun_` |  |
| 54 | `featProps_` |  |
| 58 | `featFormat_` |  |
| 63 | `featParts_` |  |
| 68 | `featDateOnly_` |  |
| 72 | `featAddDays_` |  |
| 76 | `featDaysInMonth_` |  |
| 81 | `featLatestClosedDay_` |  |
| 89 | `featOpenDay_` |  |
| 94 | `featNum_` |  |
| 100 | `featFmt_` |  |
| 104 | `featKey_` |  |
| 110 | `featIsSuper_` |  |
| 115 | `featSheetForDate_` |  |
| 127 | `featSheetMonth_` |  |
| 140 | `featParseMonth_` |  |
| 204 | `featDayCols_` |  |
| 223 | `featCanSee_` |  |
| 236 | `featMonthSheetByName_` |  |
| 246 | `featClosedDaysInMonth_` |  |
| 255 | `featKpiMap_` |  |
| 263 | `featKpiFor_` |  |
| 268 | `featAudit_` |  |
| 278 | `featUsersSheet_` |  |
| 285 | `featReadUsers_` |  |
| 319 | `featFindUser_` |  |
| 325 | `featTempPassword_` |  |
| 336 | `featValidatePassword_` |  |
| 345 | `featWritePassword_` |  |
| 349 | `featWithLock_` |  |
| 359 | `featClearRoleCache_` |  |
| 366 | `listManagedUsers` | yes |
| 395 | `saveManagedUser` | yes |
| 443 | `featRequireAnotherSuper_` |  |
| 451 | `setManagedUserDisabled` | yes |
| 476 | `resetManagedUserPassword` | yes |
| 496 | `deleteManagedUser` | yes |
| 519 | `featSessionKey_` |  |
| 528 | `featRevokeProp_` |  |
| 532 | `featRevokeSessions_` |  |
| 549 | `featSessionRevoked_` |  |
| 560 | `changeMyPassword` | yes |
| 591 | `featBackupFolder_` |  |
| 605 | `featRunBackup_` |  |
| 626 | `runBackupNow` | yes |
| 634 | `listBackups` | yes |
| 659 | `featTypicalAmount_` |  |
| 676 | `featAnomalyReason_` |  |
| 693 | `featuresPrepareDailyAudit_` |  |
| 731 | `featEditSheet_` |  |
| 745 | `featuresCommitDailyAudit_` |  |
| 776 | `getEditHistory` | yes |
| 818 | `checkDailyAnomalies` | yes |
| 850 | `featBool_` |  |
| 855 | `featGetSettings_` |  |
| 879 | `featEmailList_` |  |
| 893 | `getAutomationSettings` | yes |
| 916 | `saveAutomationSettings` | yes |
| 954 | `featTriggerInstalled_` |  |
| 964 | `featEnsureTrigger_` |  |
| 975 | `installFeatureTriggers` | yes |
| 986 | `authorizeFeatures` | yes |
| 1012 | `featDescribeResult_` |  |
| 1034 | `featRecordJob_` |  |
| 1043 | `featJobStatus_` |  |
| 1057 | `featRunJob_` |  |
| 1080 | `featuresHourlyWorker_` |  |
| 1120 | `featSendLine_` |  |
| 1146 | `featSendEmail_` |  |
| 1162 | `featEsc_` |  |
| 1173 | `featPendingTeams_` |  |
| 1213 | `featNameList_` |  |
| 1219 | `featSendReminder_` |  |
| 1266 | `featCollectRange_` |  |
| 1294 | `featTop_` |  |
| 1308 | `featSummaryReport_` |  |
| 1395 | `featDeliverSummary_` |  |
| 1403 | `featSendDailySummary_` |  |
| 1415 | `featSendWeeklySummary_` |  |
| 1424 | `runAutomationNow` | yes |
| 1438 | `featProject_` |  |
| 1462 | `featForecast_` |  |
| 1514 | `getMonthForecast` | yes |
| 1528 | `featStreaks_` |  |
| 1566 | `getLeaderboard` | yes |
| 1628 | `getMyPerformance` | yes |
| 1700 | `featTeamDaily_` |  |
| 1713 | `featHistory_` |  |
| 1736 | `featLeaderboardFor_` |  |
| 1766 | `featuresDecorateOutput_` |  |
| 1789 | `featAppIconUrl_` |  |
| 1822 | `featProfileSheet_` |  |
| 1839 | `featProfiles_` |  |
| 1880 | `featProfileRev_` |  |
| 1884 | `featValidImage_` |  |
| 1889 | `featProfileImage_` |  |
| 1898 | `featuresApplyProfileImages_` |  |
| 1921 | `featImageRef_` |  |
| 1926 | `featResolveImageRef_` |  |
| 1937 | `featuresTeamLogo_` |  |
| 1946 | `featCanEditProfile_` |  |
| 1958 | `featVjRoster_` |  |
| 1991 | `featCleanTikTokId_` |  |
| 1999 | `featWriteTikTokId_` |  |
| 2021 | `featPublicProfile_` |  |
| 2038 | `getProfileDirectory` | yes |
| 2090 | `getProfileImages` | yes |
| 2113 | `saveProfile` | yes |
| 2214 | `getSystemHealth` | yes |
| 2318 | `clearAppCaches` | yes |
| 2331 | `featuresOnSheetEdit_` |  |
| 2347 | `featSaveGuardBegin_` |  |
| 2366 | `featSaveGuardEnd_` |  |
| 2378 | `featMonthRevKey_` |  |
| 2383 | `featBumpMonthRev_` |  |
| 2393 | `featMonthCachedRead_` |  |
| 2422 | `featSessProp_` |  |
| 2426 | `featSessRead_` |  |
| 2435 | `featSessWrite_` |  |
| 2441 | `featSessId_` |  |
| 2447 | `featSessClean_` |  |
| 2452 | `featSessAlive_` |  |
| 2473 | `featSessView_` |  |
| 2482 | `accountHello` | yes |
| 2510 | `getAccountOverview` | yes |
| 2535 | `accountSignOut` | yes |
| 2563 | `getAppLinkBase` | yes |
| 2587 | `createSharePageShortLink` | yes |
| 2657 | `getSharePageLinkMeta_` |  |
| 2673 | `featAppConfig_` |  |
| 2692 | `featMcNames_` |  |
| 2710 | `getMcSchedule` | yes |
| 2784 | `featGoalsKey_` |  |
| 2788 | `featReadGoals_` |  |
| 2797 | `featGoalProgress_` |  |
| 2847 | `getGoalProgress` | yes |
| 2884 | `saveTeamGoals` | yes |
| 2933 | `featGoalSummaryBlock_` |  |
| 2967 | `featSubmissionBlock_` |  |
| 2993 | `featAuditTime_` |  |
| 2999 | `featLogSheetEdit_` |  |
| 3046 | `getAuditLog` | yes |
| 3134 | `feat2faProp_` |  |
| 3138 | `feat2faRead_` |  |
| 3147 | `featB32Encode_` |  |
| 3161 | `featB32Decode_` |  |
| 3176 | `featNewSecret_` |  |
| 3183 | `featTotp_` |  |
| 3196 | `featTotpCheck_` |  |
| 3208 | `featTicketKey_` |  |
| 3213 | `featTwoFactorGate_` |  |
| 3227 | `verifyLoginOtp` | yes |
| 3268 | `getTwoFactorStatus` | yes |
| 3289 | `beginTwoFactorSetup` | yes |
| 3306 | `confirmTwoFactorSetup` | yes |
| 3321 | `disableTwoFactor` | yes |
| 3348 | `getAvatarIndex` | yes |
| 3386 | `mspOtWorkbookId_` |  |
| 3394 | `mspCanEdit_` |  |
| 3399 | `mspDateParts_` |  |
| 3408 | `mspReadOt_` |  |
| 3451 | `getMcScheduleExtra` | yes |
| 3491 | `saveMcScheduleCells` | yes |
| 3559 | `tmKey_` |  |
| 3561 | `tmSheet_` |  |
| 3572 | `tmMovesFor_` |  |
| 3589 | `teamMoveHidden_` |  |
| 3604 | `tmDayCol_` |  |
| 3621 | `tmGrid_` |  |
| 3627 | `tmFindRowInTeam_` |  |
| 3638 | `tmTeamOfRow_` |  |
| 3648 | `tmTargetSlot_` |  |
| 3662 | `tmMasterRow_` |  |
| 3671 | `tmLockedDays_` |  |
| 3675 | `tmUser_` |  |
| 3677 | `tmRun_` |  |
| 3689 | `teamMoveVJ` | yes |
| 3771 | `tmReplaceInSheet_` |  |
| 3788 | `tmRenameJsonKeys_` |  |
| 3804 | `teamRename` | yes |
| 3872 | `teamRenameVJ` | yes |
| 3909 | `getTeamMoves` | yes |
| 3938 | `perfTz_` |  |
| 3939 | `perfDay_` |  |
| 3940 | `perfNum_` |  |
| 3941 | `perfStr_` |  |
| 3943 | `perfEmptyDay_` |  |
| 3948 | `getPerfBeacon` | yes |
| 4016 | `perfPrune_` |  |
| 4024 | `perfTime_` |  |
| 4030 | `perfProbe_` |  |
| 4044 | `perfQuota_` |  |
| 4057 | `getPerfMonitor` | yes |
| 4091 | `resetPerfMonitor` | yes |
| 4103 | `featCustomRoleCacheRevision_` |  |
| 4106 | `featCustomRoleKey_` |  |
| 4110 | `featCustomRoleGet_` |  |
| 4121 | `featCustomRoleCatalog_` |  |
| 4159 | `featCustomRoleForAssignment_` |  |
| 4160 | `listManagedRoles` | yes |
| 4167 | `saveManagedRole` | yes |
| 4193 | `deleteManagedRole` | yes |

## GuidePdf.js

| Line | Function | Public |
|---|---|---|
| 1 | `getAceGuidePdfBase64` | yes |

## I18n.js

| Line | Function | Public |
|---|---|---|
| 10 | `getI18nDictionary` | yes |

## LineOA.js

| Line | Function | Public |
|---|---|---|
| 21 | `doPost` | yes |
| 36 | `loaOut_` |  |
| 40 | `loaHandleEvent_` |  |
| 96 | `loaReply_` |  |
| 108 | `loaLinks_` |  |
| 113 | `loaUserByLineId_` |  |
| 119 | `loaSetMcReminderId_` |  |
| 129 | `loaSaveLink_` |  |
| 142 | `loaRemoveUser_` |  |
| 156 | `loaRemoveByLineId_` |  |
| 161 | `loaLog_` |  |
| 166 | `loaPushToUser_` |  |
| 174 | `getLineOaStatus` | yes |
| 203 | `createLineLinkCode` | yes |
| 218 | `unlinkLine` | yes |
| 227 | `resetLineWebhookKey` | yes |

## OpsExec.js

| Line | Function | Public |
|---|---|---|
| 29 | `opsParsedFor_` |  |
| 37 | `opsFilled_` |  |
| 41 | `opsItemKey_` |  |
| 45 | `opsReviewSheet_` |  |
| 57 | `opsReadReviews_` |  |
| 70 | `opsPrevValue_` |  |
| 82 | `opsFindSuspects_` |  |
| 130 | `opsRecentDates_` |  |
| 137 | `opsScopePending_` |  |
| 160 | `getOpsTodayWork` | yes |
| 238 | `reviewOpsItems` | yes |
| 302 | `getExecDashboard` | yes |
| 420 | `opsChartPng_` |  |
| 440 | `opsTextBars_` |  |
| 448 | `opsWeeklySummary_` |  |

## QuickTools.js

| Line | Function | Public |
|---|---|---|
| 28 | `getQuickSearchIndex` | yes |
| 41 | `qtHealthPulse_` |  |
| 94 | `qtAgo_` |  |
| 101 | `qtHealthAlert_` |  |
| 117 | `getHealthPulse` | yes |

## script.js

| Line | Function | Public |
|---|---|---|
| 29 | `mctJson_` |  |
| 38 | `mctPct_` |  |
| 43 | `mctText_` |  |
| 48 | `mctSameName_` |  |
| 52 | `mctIsMe_` |  |
| 60 | `mctAnomalySettings_` |  |
| 83 | `mctRuleFor_` |  |
| 101 | `mctTypical_` |  |
| 129 | `mctReason_` |  |
| 142 | `mctPrevMonthVjs_` |  |
| 162 | `mcAnomalyCheck_` |  |
| 183 | `getEntryHints` | yes |
| 207 | `mctRemindSettings_` |  |
| 222 | `mctTriggerInstalled_` |  |
| 232 | `getMcToolsSettings` | yes |
| 265 | `saveMcToolsSettings` | yes |
| 336 | `mctMissingTonight_` |  |
| 354 | `mctLinePush_` |  |
| 371 | `mctSendMcReminder_` |  |
| 421 | `mcToolsHourly_` |  |
| 440 | `runMcReminderNow` | yes |
| 454 | `mctSwapSheet_` |  |
| 465 | `mctReadSwaps_` |  |
| 498 | `mctFirstOpenDay_` |  |
| 508 | `mctShifts_` |  |
| 523 | `getShiftSwapData` | yes |
| 572 | `requestShiftSwap` | yes |
| 629 | `mctRewriteCell_` |  |
| 641 | `decideShiftSwap` | yes |

## รหัส.js

| Line | Function | Public |
|---|---|---|
| 2 | `appMemo_` |  |
| 11 | `getPublicSystemInfo` | yes |
| 16 | `getPublicSystemInfoRaw_` |  |
| 77 | `getWelcomeAnimationSettings` | yes |
| 108 | `saveWelcomeAnimationSettings` | yes |
| 169 | `doGet` | yes |
| 193 | `getAceGuideUrl` | yes |
| 205 | `sheetText_` |  |
| 224 | `normalizePlatform_` |  |
| 229 | `logSystemData_` |  |
| 270 | `getSystemLogs` | yes |
| 380 | `recordAceBExportDownload` | yes |
| 420 | `recordExportActivity` | yes |
| 454 | `getAppNotifications` | yes |
| 528 | `getAdminNotificationSettings` | yes |
| 595 | `getChatNotificationSettings` | yes |
| 632 | `getTelegramChatTargets` | yes |
| 708 | `saveChatNotificationSettings` | yes |
| 717 | `saveChatNotificationSettingsImpl_` |  |
| 830 | `testChatNotification` | yes |
| 853 | `saveAdminNotificationSettings` | yes |
| 1015 | `isChatNotificationEnabled_` |  |
| 1035 | `dispatchAppAnnouncements_` |  |
| 1079 | `dispatchChatNoticeOnce_` |  |
| 1113 | `authorizeChatUrlFetch_` |  |
| 1127 | `compareAppVersion_` |  |
| 1141 | `loginUser` | yes |
| 1224 | `normalizeRole_` |  |
| 1238 | `adminUsersColumns_` |  |
| 1308 | `ensureAdminUsersOpFlagColumn_` |  |
| 1324 | `isOPFlagEnabled_` |  |
| 1331 | `roleAllowedForRequirement_` |  |
| 1344 | `createLoginSession_` |  |
| 1389 | `requireRole_` |  |
| 1464 | `requireDailyEntryAdmin_` |  |
| 1473 | `logoutSession` | yes |
| 1485 | `validateSession` | yes |
| 1490 | `validateSessionImpl_` |  |
| 1498 | `isTotalRow_` |  |
| 1519 | `isHeaderOrReserved_` |  |
| 1549 | `getMonthlyTeamNameList_` |  |
| 1554 | `getMonthlyTeamNameListRaw_` |  |
| 1583 | `isMonthlyTeamHeader_` |  |
| 1634 | `getMonthIndexFromSheetName_` |  |
| 1651 | `isMonthlySheetName_` |  |
| 1655 | `getMonthlySheets_` |  |
| 1662 | `key` | yes |
| 1676 | `getVJInactiveStatusMap_` |  |
| 1681 | `getVJInactiveStatusMapRaw_` |  |
| 1703 | `getVJCurrentTeamMap_` |  |
| 1729 | `getCurrentTeamNameSet_` |  |
| 1772 | `isTeamDataHeaderRow_` |  |
| 1804 | `getTeamStatusMap_` |  |
| 1809 | `getTeamStatusMapRaw_` |  |
| 1827 | `isTeamDissolved_` |  |
| 1838 | `getActiveMonthlyTeamNames_` |  |
| 1844 | `getOrCreateTeamStatusSheet_` |  |
| 1854 | `upsertTeamStatus_` |  |
| 1863 | `managedTeamMembers_` |  |
| 1876 | `managedTeamNameValid_` |  |
| 1885 | `getTeamManagementData` | yes |
| 1890 | `getTeamManagementDataImpl_` |  |
| 1999 | `saveVJTeamAssignments` | yes |
| 2004 | `saveVJTeamAssignmentsImpl_` |  |
| 2151 | `findMonthlyTeamBlock_` |  |
| 2177 | `findMonthlyVJRow_` |  |
| 2182 | `moveMonthlyVJRow_` |  |
| 2233 | `saveManagedTeamStatus` | yes |
| 2248 | `saveManagedTeamStatusImpl_` |  |
| 2310 | `addManagedTeam` | yes |
| 2388 | `appendMonthlyTeamBlock_` |  |
| 2502 | `ensureCurrentMonthlySheet_` |  |
| 2663 | `getTargetSheet_` |  |
| 2688 | `detectTeamAndVJColumns_` |  |
| 2706 | `findMCRowForTeam_` |  |
| 2764 | `getDefaultAvatar_` |  |
| 2773 | `fetchTikTokAvatar_` |  |
| 2782 | `getVJProfilesMap_` |  |
| 2826 | `getVJMasterRows_` |  |
| 2835 | `getInitialData` | yes |
| 2840 | `getInitialDataImpl_` |  |
| 2899 | `getDateColumnIndex_` |  |
| 2920 | `getDateColumnIndexFromData_` |  |
| 2934 | `getTeamDataRows_` |  |
| 2944 | `getMCNameFromTeamData_` |  |
| 2962 | `teamTikTokLookupKey_` |  |
| 2973 | `getTeamTikTokIds_` |  |
| 2986 | `getLiveAccountDataFromTeamData_` |  |
| 2991 | `getLiveAccountDataFromTeamDataRaw_` |  |
| 3022 | `getTeamProfileImages` | yes |
| 3097 | `getTeamLogoMap_` |  |
| 3102 | `getTeamLogoMapRaw_` |  |
| 3122 | `saveTeamLogo` | yes |
| 3131 | `saveTeamLogoImpl_` |  |
| 3187 | `getMonthlyVJLastDataDayMap_` |  |
| 3215 | `getVJsByTeam` | yes |
| 3218 | `getDailyEntryVJs` | yes |
| 3223 | `getDailyEntryVJsImpl_` |  |
| 3226 | `readTeamDailyVJs_` |  |
| 3383 | `parseDiamondAmount_` |  |
| 3393 | `validateAceBExportMetadata_` |  |
| 3411 | `upsertAceBExportMetadata_` |  |
| 3488 | `dailyAdjustmentSheet_` |  |
| 3498 | `saveDailyAdjustments_` |  |
| 3517 | `readDailyAdjustments_` |  |
| 3528 | `saveDailyData` | yes |
| 3545 | `saveDailyDataImpl_` |  |
| 3774 | `completeDailySaveProcessing` | yes |
| 3869 | `getAceBMonthlyExportData` | yes |
| 3874 | `getAceBMonthlyExportDataImpl_` |  |
| 3971 | `aceBExportMetadataIndex_` |  |
| 4004 | `getAceBAllMonthsExportData` | yes |
| 4009 | `getAceBAllMonthsExportDataImpl_` |  |
| 4041 | `getMonthlyOPData` | yes |
| 4046 | `getMonthlyOPDataImpl_` |  |
| 4147 | `getOPMonthlyPerformance` | yes |
| 4249 | `getOrCreateOPTeamConfigSheet_` |  |
| 4259 | `readOPTeamSettings_` |  |
| 4290 | `getOrCreateOPAccessSheet_` |  |
| 4312 | `readOPAccountAccess_` |  |
| 4320 | `parse` | yes |
| 4341 | `mcPageCatalog_` |  |
| 4353 | `mcPageAccessSheet_` |  |
| 4364 | `mcPageAccessCacheKey_` |  |
| 4367 | `readMCPageAccess_` |  |
| 4407 | `getMCPageAccessForUser_` |  |
| 4410 | `mcHasPage_` |  |
| 4414 | `requireMCPage_` |  |
| 4421 | `withMCPageRequest_` |  |
| 4436 | `getMCPageAccessManagementData` | yes |
| 4480 | `saveMCPageAccess` | yes |
| 4550 | `getOPAccessManagementData` | yes |
| 4699 | `setAdminUserOPFlag` | yes |
| 4745 | `saveOPAccountAccess` | yes |
| 4884 | `getOPTeamSettings` | yes |
| 4889 | `getOPTeamSettingsImpl_` |  |
| 4913 | `saveOPTeamSetting` | yes |
| 4922 | `saveOPTeamSettingImpl_` |  |
| 4990 | `getOPNameSuggestions` | yes |
| 4993 | `getDailyEntryOPSuggestions` | yes |
| 5002 | `readOPNameSuggestions_` |  |
| 5084 | `chatSummaryShortUrl_` |  |
| 5110 | `sendChatNotification_` |  |
| 5268 | `allowChatNotification_` |  |
| 5284 | `logSubmissionRecord_` |  |
| 5318 | `getSummaryData` | yes |
| 5325 | `getRevenueReportsData` | yes |
| 5334 | `getSummaryDataImpl_` |  |
| 5521 | `deleteKPITarget` | yes |
| 5530 | `deleteKPITargetImpl_` |  |
| 5559 | `kpiNameKey_` |  |
| 5562 | `kpiMonthKey_` |  |
| 5565 | `parseKPITarget_` |  |
| 5576 | `kpiStoredTarget_` |  |
| 5583 | `getKPIDataMap_` |  |
| 5588 | `getKPIDataMapRaw_` |  |
| 5615 | `getKPIData` | yes |
| 5622 | `getKPIDataImpl_` |  |
| 5743 | `saveKPITarget` | yes |
| 5748 | `saveKPITargetImpl_` |  |
| 5752 | `saveBulkKPITargets` | yes |
| 5757 | `saveBulkKPITargetsImpl_` |  |
| 5894 | `getSubmissionStatusData` | yes |
| 5979 | `parseDailyAuditValue_` |  |
| 6008 | `getDailySubmissionAudit` | yes |
| 6013 | `getDailySubmissionAuditImpl_` |  |
| 6168 | `createGoogleDocReport` | yes |
| 6280 | `getMultiMonthSummaryData` | yes |
| 6285 | `getMultiMonthSummaryDataImpl_` |  |
| 6563 | `getTodaySubmissionAlert` | yes |
| 6639 | `isNoMCSchedule_` |  |
| 6646 | `isNonWorkingMCSchedule_` |  |
| 6655 | `bonusCalculateTier_` |  |
| 6668 | `bonusMonthContext_` |  |
| 6727 | `bonusDefaults_` |  |
| 6741 | `bonusGetWorkspace` | yes |
| 6916 | `bonusUpdateSchedule` | yes |
| 6958 | `saveMCScheduleEntry` | yes |
| 7107 | `bonusGetLogs` | yes |
| 7144 | `bonusDefaultCommissionConfig_` |  |
| 7187 | `bonusValidateCommissionConfig_` |  |
| 7190 | `positive` | yes |
| 7197 | `nonnegative` | yes |
| 7292 | `bonusValidateDailyTiers_` |  |
| 7328 | `bonusDailyTierResult_` |  |
| 7342 | `bonusValidateMonthlyTargets_` |  |
| 7376 | `bonusMonthlyTargetResult_` |  |
| 7391 | `bonusSaveMonthlyTargets` | yes |
| 7434 | `bonusReadCommissionConfig_` |  |
| 7450 | `bonusSaveCommissionConfig` | yes |
| 7517 | `bonusSaveDailyBonusRule` | yes |
| 7569 | `bonusGetFXRate` | yes |
| 7610 | `bonusApplyCommission_` |  |
| 7617 | `personKey` | yes |
| 7627 | `cents` | yes |
| 7767 | `bonusGetPersonImages` | yes |
| 7840 | `mcAccessScope_` |  |
| 7957 | `accessIdentityKey_` |  |
| 7963 | `meaningfulTikTokId_` |  |
| 7969 | `opVJAccessKey_` |  |
| 7972 | `isOPAccountForScope_` |  |
| 7993 | `mcCanSeeTeam_` |  |
| 7996 | `mcCanSeeVJ_` |  |
| 8005 | `requireOPPage_` |  |
| 8012 | `requireMCTeam_` |  |
| 8018 | `scopedTeamMap_` |  |
| 8027 | `getDailyEntrySetup` | yes |
| 8034 | `getDailyEntrySetupImpl_` |  |
| 8056 | `requireDailyEntryTeam_` |  |
| 8067 | `requireDailyEntryDay_` |  |
| 8076 | `readMCStudioAssignments_` |  |
| 8100 | `getMCStudioAccounts_` |  |
| 8118 | `getMCStudioSettings` | yes |
| 8172 | `saveMCStudioAssignment` | yes |
| 8278 | `getSavedDailyMC_` |  |
| 8292 | `readStudioRegistry_` |  |
| 8334 | `validateStudioText_` |  |
| 8347 | `writeStudioSetting_` |  |
| 8371 | `getStudioSettings` | yes |
| 8391 | `saveStudioSetting` | yes |
| 8450 | `addStudioSetting` | yes |
| 8493 | `archiveStudioSetting` | yes |
| 8551 | `requireEnabledDailyStudio_` |  |
| 8574 | `getRevenueVJBinding_` |  |
| 8591 | `revenueOwnVJ_` |  |
| 8599 | `revenueDefaultConfig_` |  |
| 8632 | `revenueValidateConfig_` |  |
| 8746 | `revenueReadConfig_` |  |
| 8751 | `revenueReadConfigRaw_` |  |
| 8775 | `saveRevenueConfig` | yes |
| 8829 | `revenueCalculateEntity_` |  |
| 8956 | `getRevenueDashboard` | yes |
| 8961 | `getRevenueDashboardImpl_` |  |
| 9039 | `days` | yes |
| 9255 | `getRevenueVJBindings` | yes |
| 9282 | `saveRevenueVJBinding` | yes |
| 9336 | `recordRevenueDailySnapshot_` |  |
| 9447 | `withAppRequest_` |  |
| 9457 | `openAppSpreadsheet_` |  |
| 9464 | `revenueCacheVersion_` |  |
| 9471 | `invalidateRevenueCache_` |  |
| 9484 | `revenueCacheRead_` |  |
| 9510 | `revenueCacheWrite_` |  |
| 9535 | `readRevenueScopedSource_` |  |
| 9568 | `revenueSummaryProjection_` |  |
| 9575 | `getRevenueDetails` | yes |
| 9600 | `invalidateRevenueFromEdit_` |  |
| 9608 | `setupPerformanceCacheTrigger_` |  |
| 9619 | `revenueScopedCacheKey_` |  |
| 9645 | `revenueDailyTiers_` |  |
| 9677 | `revenueDayRates_` |  |
| 9682 | `revenueDayRatesRaw_` |  |
| 9703 | `revenueDate_` |  |
| 9711 | `revenueToday_` |  |
| 9714 | `revenueStoreDayRate_` |  |
| 9777 | `saveRevenueDayRate` | yes |
| 9797 | `revenueAPISettings_` |  |
| 9806 | `getRevenueAPISettings` | yes |
| 9818 | `revenueAPIURL_` |  |
| 9830 | `saveRevenueAPISettings` | yes |
| 9864 | `revenueFetchJSON_` |  |
| 9878 | `revenueCheckAsOf_` |  |
| 9884 | `revenueSyncRates_` |  |
| 9940 | `syncRevenueRates` | yes |
| 9952 | `syncRevenueRatesScheduled_` |  |
| 9973 | `revenueAuthorizationError_` |  |
| 9978 | `revenueFriendlyError_` |  |
| 9984 | `setupRevenueAuthorization_` |  |
| 9997 | `officialReportHash_` |  |
| 10002 | `officialMCMap_` |  |
| 10029 | `createOfficialBonusReport` | yes |
| 10224 | `officialReadRecord_` |  |
| 10238 | `getOfficialBonusReport` | yes |
| 10270 | `approveOfficialBonusReport` | yes |
| 10298 | `listOfficialBonusReports` | yes |
| 10349 | `revenueContinuation_` |  |
| 10382 | `revenueDailyAward_` |  |
| 10403 | `revenueMergeDayStatus_` |  |
| 10417 | `revenueProfileStatuses_` |  |
| 10435 | `appResponse_` |  |
| 10440 | `appWithLock_` |  |
| 10456 | `appFindRow_` |  |
| 10470 | `appA1_` |  |
| 10476 | `appReadGrid_` |  |
| 10484 | `appCachedRead_` |  |
| 10506 | `appPatchCells_` |  |
| 10546 | `appReadAccount_` |  |
| 10557 | `flushPerformanceCache` | yes |
| 10567 | `getAppStartupData` | yes |
| 10597 | `appUpsertConfig_` |  |
| 10634 | `performanceJobRead_` |  |
| 10640 | `performanceJobWrite_` |  |
| 10646 | `performanceJobPublic_` |  |
| 10668 | `performanceEnsureTrigger_` |  |
| 10675 | `startPerformanceSummary` | yes |
| 10721 | `getPerformanceSummaryStatus` | yes |
| 10729 | `cancelPerformanceSummary` | yes |
| 10744 | `getPerformanceSummaryRows` | yes |
| 10765 | `removePerformanceSummary` | yes |
| 10782 | `performanceJobHeaders_` |  |
| 10796 | `performanceJobRows_` |  |
| 10800 | `literal` | yes |
| 10820 | `revenuePersonKey_` |  |
| 10827 | `performanceNextBatch_` |  |
| 10898 | `performanceJobWorker_` |  |
| 11002 | `performanceStopIdleTrigger_` |  |
| 11022 | `listPerformanceSummaryJobs` | yes |
| 11045 | `chatOutboxHeaders_` |  |
| 11060 | `chatOutboxConfigured_` |  |
| 11075 | `chatOutboxEnsureTrigger_` |  |
| 11083 | `enqueueDailyChat_` |  |
| 11131 | `chatOutboxPublic_` |  |
| 11144 | `listChatOutbox` | yes |
| 11158 | `retryChatOutbox` | yes |
| 11185 | `chatOutboxClaim_` |  |
| 11240 | `chatOutboxWorker_` |  |
| 11325 | `submissionAlertTime_` |  |
| 11332 | `submissionAlertBeforeCutoff_` |  |
| 11338 | `getSubmissionAlertTime` | yes |
| 11347 | `saveSubmissionAlertTime` | yes |
