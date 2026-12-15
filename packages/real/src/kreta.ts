// The values Kréta's mobile login expects. client ID, scope, User-Agent and apiKey are the ones Pala sends (lib/api/api.dart).
export const IDP = "https://idp.e-kreta.hu";
export const CLIENT_ID = "kreta-ellenorzo-student-mobile-ios";
export const REDIRECT_URI = "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect";
export const SCOPE =
  "openid email offline_access kreta-ellenorzo-webapi.public kreta-eugyintezes-webapi.public kreta-fileservice-webapi.public kreta-mobile-global-webapi.public kreta-dkt-webapi.public kreta-ier-webapi.public";
export const APP_HEADERS = {
  "User-Agent": "eKretaStudent/264745 CFNetwork/1494.0.7 Darwin/23.4.0",
  apiKey: "21ff6c25-d1da-4a68-a811-c881a6057463",
};
