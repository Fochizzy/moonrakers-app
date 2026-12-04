const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Phone-friendly sign-in forms (browser and Android): email fields bring up the
// email keyboard without autocapitalize or autocorrect, password fields tell
// password managers what they hold, and the return key moves to the next field
// or submits. Browsers keep saved logins in their own password manager, so the
// app's Remember me toggle is native-only.

const projectRoot = path.resolve(__dirname, "..");

function read(relPath) {
  return fs.readFileSync(path.join(projectRoot, relPath), "utf8");
}

/** The single <TextInput ... /> element whose source contains `marker`. */
function textInput(source, marker, label) {
  const inputs = [...source.matchAll(/<TextInput\b[\s\S]*?\/>/g)]
    .map((match) => match[0])
    .filter((input) => input.includes(marker));
  assert.equal(inputs.length, 1, `expected exactly one ${label} field`);
  return inputs[0];
}

function assertProps(input, props, label) {
  for (const prop of props) {
    assert.ok(input.includes(prop), `expected the ${label} field to set ${prop}`);
  }
}

const EMAIL_PROPS = [
  'keyboardType="email-address"',
  'autoCapitalize="none"',
  "autoCorrect={false}",
  'autoComplete="email"',
  'textContentType="emailAddress"',
  'returnKeyType="next"',
  'submitBehavior="submit"',
];

// --- login -----------------------------------------------------------------------------
const loginSource = read("app/login.tsx");

const loginEmail = textInput(loginSource, 'placeholder="Email"', "login email");
assertProps(loginEmail, EMAIL_PROPS, "login email");
assert.match(loginEmail, /onSubmitEditing=\{\(\) => passwordInputRef\.current\?\.focus\(\)\}/);

const loginPassword = textInput(loginSource, 'placeholder="Password"', "login password");
assertProps(
  loginPassword,
  [
    "ref={passwordInputRef}",
    "secureTextEntry={!passwordVisible}",
    'autoComplete="current-password"',
    'returnKeyType="go"',
    "onSubmitEditing={handleLogin}",
  ],
  "login password",
);

assert.match(
  loginSource,
  /\{Platform\.OS !== "web" \? \(\s*<Pressable\s+accessibilityRole="checkbox"[\s\S]*?Remember me<\/Text>\s*<\/Pressable>\s*\) : null\}/,
  "expected the Remember me toggle to be hidden on web, where nothing is stored",
);

// --- register --------------------------------------------------------------------------
const registerSource = read("app/register.tsx");

const registerEmail = textInput(registerSource, 'placeholder="Email"', "register email");
assertProps(registerEmail, EMAIL_PROPS, "register email");
assert.match(registerEmail, /onSubmitEditing=\{\(\) => passwordInputRef\.current\?\.focus\(\)\}/);

const registerPassword = textInput(
  registerSource,
  'placeholder="Password (6+ characters)"',
  "register password",
);
assertProps(
  registerPassword,
  [
    "ref={passwordInputRef}",
    "secureTextEntry",
    'autoComplete="new-password"',
    'returnKeyType="next"',
    'submitBehavior="submit"',
  ],
  "register password",
);
assert.match(registerPassword, /onSubmitEditing=\{\(\) => playerNameInputRef\.current\?\.focus\(\)\}/);

const registerUsername = textInput(registerSource, '"Guest username" : "Username"', "register username");
assertProps(
  registerUsername,
  [
    "ref={playerNameInputRef}",
    'autoComplete={Platform.OS === "web" ? (profileMode === "claim-guest" ? "off" : "nickname") : undefined}',
    'returnKeyType={profileMode === "claim-guest" ? "next" : "done"}',
  ],
  "register username",
);
assert.match(
  registerUsername,
  /onSubmitEditing=\{\s*profileMode === "claim-guest"\s*\? \(\) => guestPasscodeInputRef\.current\?\.focus\(\)\s*: undefined\s*\}/,
  "expected the username to move on to the guest passcode, and otherwise just close the keyboard",
);

const guestPasscode = textInput(registerSource, 'placeholder="Guest passcode"', "guest passcode");
assertProps(
  guestPasscode,
  [
    "ref={guestPasscodeInputRef}",
    "secureTextEntry",
    'autoComplete="off"',
    'returnKeyType="go"',
    "onSubmitEditing={handleRegister}",
  ],
  "guest passcode",
);

// --- reset password -------------------------------------------------------------------
const resetSource = read("app/reset-password.tsx");

const newPassword = textInput(resetSource, 'placeholder="New password (6+ characters)"', "new password");
assertProps(
  newPassword,
  ["secureTextEntry", 'autoComplete="new-password"', 'returnKeyType="next"', 'submitBehavior="submit"'],
  "new password",
);
assert.match(newPassword, /onSubmitEditing=\{\(\) => confirmPasswordInputRef\.current\?\.focus\(\)\}/);

const confirmPassword = textInput(resetSource, 'placeholder="Confirm new password"', "confirm password");
assertProps(
  confirmPassword,
  [
    "ref={confirmPasswordInputRef}",
    "secureTextEntry",
    'autoComplete="new-password"',
    'returnKeyType="go"',
    "onSubmitEditing={handleSavePassword}",
  ],
  "confirm password",
);

console.log("web-auth-forms.test.cjs passed");
