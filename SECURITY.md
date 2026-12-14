# Keeping this repo owner-only

Your iPhone and iPad run whatever is on `main` (see `Updater.js`), so whoever can push to `main` can run code on your devices. These steps protect your GitHub account, which is the only way in.

## Already done
- [x] You are the only collaborator.
- [x] Ruleset `owner-only-main`: only repo admins can update `main`; force-push and branch deletion are blocked.
- [x] Issues, wiki, projects and discussions are off.

## 1. Two-factor authentication (most important)
GitHub -> Settings -> Password and authentication.
- [ ] Add a **passkey** or an authenticator app, plus a security key if you have one.
- [ ] Download the recovery codes and store them outside GitHub (password manager).
- [ ] Remove SMS as the only second factor if it's enabled.

## 2. Signed commits (proves a commit came from you)
Uses an SSH key, no GPG needed. Run on your PC:

```powershell
ssh-keygen -t ed25519 -f "$HOME\.ssh\github_signing" -C "github-signing"
git config --global gpg.format ssh
git config --global user.signingkey "$HOME\.ssh\github_signing.pub"
git config --global commit.gpgsign true
gh auth refresh -h github.com -s admin:ssh_signing_key
gh ssh-key add "$HOME\.ssh\github_signing.pub" --type signing --title "PC signing key"
```

Then check that the next commit shows **Verified** on GitHub. Optional hardening: in GitHub -> Settings -> SSH and GPG keys, turn on **Flag unsigned commits as unverified** (vigilante mode).

Optional: once signed commits work, add the `required_signatures` rule to the `owner-only-main` ruleset (repo -> Settings -> Rules). Don't enable it before that, or your own pushes will be rejected.

## 3. Keep the door shut
- [ ] Don't add collaborators or deploy keys. Check: `gh api repos/ShreyJariwala/scriptable-widgets/collaborators --jq ".[].login"` should list only you.
- [ ] Check: `gh api repos/ShreyJariwala/scriptable-widgets/keys --jq ".[].title"` should print nothing.
- [ ] Review GitHub -> Settings -> Applications for OAuth apps and tokens you don't recognise; revoke them.
- [ ] Prefer the `gh` keyring login over personal access tokens. If you create one, make it fine-grained, limited to this repo, with an expiry.
- [ ] Never commit tokens. Keep API tokens in the Scriptable Keychain.

## 4. If something looks wrong
1. Revoke sessions and tokens on GitHub and change your password.
2. Revert the bad commit and push (`git revert <sha>`). Devices pick up the fix on the next in-app run.
3. Restore a previous script on a device from its `<name>.js.bak` file.
