  /** Picture of the signed-in person for the account button, '' while it is unknown. Loads the card once when the start page was skipped. */
  var asked = '';
  window.aceMyPicture = function () {
    var u = loggedUserInfo || {}, own = S.token === u.sessionToken && S.data;
    if (own) return ttPicture(S.data.profile.tiktok).replace('<img ', '<img style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:inherit" ');
    if (u.sessionToken && asked !== u.sessionToken && FEAT_PAGES.home && FEAT_PAGES.home.roles.indexOf(String(u.role).toUpperCase()) >= 0) {
      asked = u.sessionToken;
      setTimeout(function () { if (loggedUserInfo && loggedUserInfo.sessionToken === asked && !(S.token === asked && (S.data || S.busy))) load(); }, 6000);
    }
    return '';
  };
