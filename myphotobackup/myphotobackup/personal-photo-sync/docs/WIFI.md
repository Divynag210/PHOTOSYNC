# Connecting over Wi-Fi or a hotspot

It works when both are on the same Wi-Fi, when the PC joins the phone's hotspot, or when the phone joins
the PC's. No internet is needed.

1. Start the Windows app. If Windows Firewall asks, **allow it on both Private and Public networks**; a
   hotspot is often marked Public.
2. The **Dashboard** shows the addresses a phone can use.
3. Open **QR Code Pairing**, show a code and scan it in the phone app.

## When the address changes

Another network, a restarted hotspot or a cable gives the PC a new address. The phone looks for it on the
networks it is on and reconnects by itself, which can take up to a minute. Pair again only if it stays
**PC not found** although both are connected.

## Not encrypted

This uses plain HTTP. Anyone else on the same network can read what is sent, including photos and the
phone's login token. Use your own hotspot or a home Wi-Fi you trust, and **Stop Server** elsewhere. The
phone app connects only to private network addresses, and the PC refuses callers from any other.

## Phone cannot reach the PC

- Both devices must be on the same network. Guest Wi-Fi often blocks devices from seeing each other.
- Check **Windows Security > Firewall > Allow an app** for Electron (or Personal Photo Sync).
- A VPN on either device can get in the way.
