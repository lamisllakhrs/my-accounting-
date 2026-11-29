import {
    AUTH_EVENTS,
    MissingIdentityError,
    acceptInvite,
    getUser,
    handleAuthCallback,
    login,
    logout,
    onAuthChange,
    requestPasswordRecovery,
    signup,
    updateUser,
} from '@netlify/identity';

const screens = {
    login: ['Sign in', 'Enter your email to access your workspace and Observer view.', 'Sign in'],
    signup: ['Create an account', 'Confirm your email to activate your workspace.', 'Create account'],
    forgot: ['Reset your password', 'We’ll send a link to your account email.', 'Send reset link'],
    reset: ['Choose a new password', 'Use at least 8 characters for your new password.', 'Update password'],
    invite: ['Accept your invitation', 'Choose a password to activate your workspace.', 'Accept invitation'],
};

const recoveryFlag = 'money-map-recovery-pending';
const recoverySent = 'If that email has an account, a password reset link will arrive shortly.';
const signInError = 'Check your email and password. If you just signed up, confirm your email first.';

function pendingRecovery() {
    try {
        return sessionStorage.getItem(recoveryFlag) === '1';
    } catch {
        return false;
    }
}

function saveRecoveryPending(pending) {
    try {
        if (pending) sessionStorage.setItem(recoveryFlag, '1');
        else sessionStorage.removeItem(recoveryFlag);
    } catch {
        // The current tab can complete recovery without browser storage.
    }
}

function startAuthentication() {
    if (document.body.dataset.hosted !== 'true') return;
    const get = id => document.getElementById(id);
    const t = key => window.moneyLocale?.t(key) ?? key;
    const form = get('auth-form');
    const email = form.elements.namedItem('email');
    const password = form.elements.namedItem('password');
    const submit = get('auth-submit');
    const signOut = get('sign-out-button');
    const feedback = get('auth-feedback');
    const accountFeedback = get('account-feedback') || get('notice');
    const modeButtons = [...document.querySelectorAll('[data-auth-mode]')];
    let mode = 'login';
    let notice = null;
    let busy = true;
    let inviteToken = null;

    const session = { account: null, ready: false, expired };
    window.moneySession = session;

    function publish(identity) {
        const account = typeof identity?.id === 'string' && identity.id
            ? { id: identity.id, email: identity.email ?? '' }
            : null;
        if (session.ready && account?.id === session.account?.id && account?.email === session.account?.email) return;
        session.ready = true;
        session.account = account;
        get('account-email').textContent = account?.email ?? '';
        document.dispatchEvent(new CustomEvent('money:session', { detail: { account } }));
    }

    function render() {
        const [heading, description, action] = screens[mode];
        const insideCallback = mode === 'reset' || mode === 'invite';
        const needsPassword = mode !== 'forgot';
        get('auth-heading').textContent = t(heading);
        get('auth-description').textContent = t(description);
        get('auth-email-field').hidden = insideCallback;
        get('auth-password-field').hidden = !needsPassword;
        get('auth-tabs').hidden = insideCallback;
        email.disabled = insideCallback;
        email.required = !insideCallback;
        password.disabled = !needsPassword;
        password.required = needsPassword;
        password.minLength = mode === 'login' ? 0 : 8;
        password.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
        submit.textContent = t(action);
        submit.disabled = busy;
        signOut.disabled = busy;
        form.setAttribute('aria-busy', String(busy));
        feedback.textContent = notice ? t(notice.key) : '';
        feedback.dataset.tone = notice?.tone ?? '';
        feedback.hidden = !notice;
        modeButtons.forEach(button => {
            button.disabled = busy;
            button.hidden = insideCallback && !get('auth-tabs').contains(button);
            button.setAttribute('aria-pressed', String(button.dataset.authMode === mode));
        });
    }

    function show(key, tone = 'error') {
        notice = key ? { key, tone } : null;
        render();
    }

    function changeMode(next) {
        mode = next;
        password.value = '';
        show(null);
    }

    function authProblem(error, fallback) {
        return error instanceof MissingIdentityError || error?.status >= 500 || error?.name === 'TypeError'
            ? 'Sign-in is temporarily unavailable. Please try again.'
            : error?.status === 429
                ? 'Too many attempts. Wait a moment and try again.'
                : fallback;
    }

    function expired() {
        saveRecoveryPending(false);
        changeMode('login');
        publish(null);
        show('Your session ended. Sign in again to continue.');
    }

    async function submitForm(event) {
        event.preventDefault();
        if (busy || !form.reportValidity()) return;
        const address = email.value.trim();
        const passphrase = password.value;
        password.value = '';
        busy = true;
        show(null);
        try {
            switch (mode) {
                case 'signup': {
                    const identity = await signup(address, passphrase);
                    if (identity.confirmedAt) {
                        publish(await getUser());
                        if (session.account) return;
                    }
                    changeMode('login');
                    show('Check your email for a confirmation link, then sign in.', 'success');
                    return;
                }
                case 'forgot':
                    try {
                        await requestPasswordRecovery(address);
                    } catch (error) {
                        if (error?.status !== 404 && error?.status !== 422) throw error;
                    }
                    show(recoverySent, 'success');
                    return;
                case 'reset':
                    await updateUser({ password: passphrase });
                    saveRecoveryPending(false);
                    changeMode('login');
                    publish(await getUser());
                    if (!session.account) show('Password updated. Sign in with your new password.', 'success');
                    return;
                case 'invite': {
                    const identity = await acceptInvite(inviteToken, passphrase);
                    inviteToken = null;
                    email.value = identity.email ?? '';
                    changeMode('login');
                    show('Your invitation was accepted. Sign in to continue.', 'success');
                    return;
                }
                default:
                    publish(await login(address, passphrase));
            }
        } catch (error) {
            const fallback = {
                signup: 'Could not create an account. Check your details or try signing in.',
                forgot: 'Could not request a password reset. Please try again.',
                reset: 'Could not update your password. Please try again.',
                invite: 'This invitation could not be accepted. Open the invitation email and try again.',
            }[mode] ?? signInError;
            show(authProblem(error, fallback));
        } finally {
            busy = false;
            render();
        }
    }

    async function signOutCurrentAccount() {
        if (busy || !session.account) return;
        busy = true;
        render();
        if (accountFeedback) accountFeedback.hidden = true;
        try {
            await logout();
            saveRecoveryPending(false);
            form.reset();
            changeMode('login');
            publish(null);
        } catch {
            if (accountFeedback) {
                accountFeedback.textContent = t('Could not sign out. Please try again.');
                accountFeedback.hidden = false;
            }
        } finally {
            busy = false;
            render();
        }
    }

    async function restore() {
        try {
            const callback = await handleAuthCallback();
            if (callback?.type === 'recovery' && callback.user) {
                saveRecoveryPending(true);
                changeMode('reset');
                publish(null);
                return;
            }
            if (callback?.type === 'invite' && callback.token) {
                inviteToken = callback.token;
                changeMode('invite');
                publish(null);
                return;
            }
            if (callback?.user) saveRecoveryPending(false);
            const identity = callback?.user ?? await getUser();
            if (identity && pendingRecovery()) {
                changeMode('reset');
                publish(null);
            } else {
                if (!identity) saveRecoveryPending(false);
                publish(identity);
            }
        } catch {
            const hash = new URLSearchParams(window.location.hash.slice(1));
            const tokenNames = ['access_token', 'confirmation_token', 'recovery_token', 'invite_token', 'email_change_token'];
            if (tokenNames.some(name => hash.has(name))) {
                window.history.replaceState(null, '', window.location.pathname + window.location.search);
            }
            publish(null);
            show('This sign-in link could not be completed. Check your email or request a new link.');
        } finally {
            busy = false;
            render();
        }
    }

    modeButtons.forEach(button => button.addEventListener('click', event => {
        event.preventDefault();
        if (busy) return;
        changeMode(button.dataset.authMode);
        email.focus();
    }));
    form.addEventListener('submit', submitForm);
    signOut.addEventListener('click', signOutCurrentAccount);
    document.addEventListener('money:language', render);
    onAuthChange((event, identity) => {
        if (!session.ready || busy || mode === 'reset' || mode === 'invite') return;
        if (event === AUTH_EVENTS.LOGOUT) {
            saveRecoveryPending(false);
            changeMode('login');
            publish(null);
        } else if (event === AUTH_EVENTS.LOGIN || event === AUTH_EVENTS.USER_UPDATED) {
            publish(identity);
        }
    });

    render();
    void restore();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startAuthentication, { once: true });
} else {
    startAuthentication();
}
