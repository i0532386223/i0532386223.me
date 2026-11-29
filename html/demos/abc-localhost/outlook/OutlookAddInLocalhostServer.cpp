// Local HTTPS server for the Outlook send add-in. It uses header-only
// cpp-httplib with OpenSSL and listens on 127.0.0.1:81. POST /check
// takes the form field marker=present or marker=absent. HTTP 200 returns
// {"allow":false} for a marked draft or {"allow":true} for a clean draft.
// Library: https://github.com/yhirose/cpp-httplib

// Enable HTTPS in cpp-httplib through OpenSSL.
#define CPPHTTPLIB_OPENSSL_SUPPORT
#include <httplib.h>

#include <cstdlib>
#include <grp.h>
#include <iostream>
#include <pwd.h>
#include <unistd.h>

int main(int argc, char* argv[]) {
    std::cout << std::unitbuf;
    if (argc != 3) {
        std::cout << "Usage: OutlookServer CERT_PEM KEY_PEM\n";
        return EXIT_FAILURE;
    }

    // Load the certificate and private key for outlook-test.localhost.
    // TLS uses these files to authenticate the server.
    std::cout << "Load the TLS certificate and key.\n";
    httplib::SSLServer server(argv[1], argv[2]);
    if (!server.is_valid()) {
        std::cout << "Could not load the certificate or key. Check the PEM files.\n";
        return EXIT_FAILURE;
    }

    // The add-in sends one short form field. Limit the request size.
    server.set_payload_max_length(128);
    server.Post("/check", [](const httplib::Request& request, httplib::Response& response) {
        std::cout << "Handle POST /check. Check the Outlook runtime origin.\n";
        // The browser sets Origin from the hosted event page. Accept that origin
        // and local command-line checks without an Origin header.
        constexpr auto site = "https://i0532386223.me";
        const auto origin = request.get_header_value("Origin");
        if (!origin.empty() && origin != site) {
            response.status = 403;
            std::cout << "Reject POST /check from another origin (HTTP 403).\n";
            return;
        }
        // This CORS header lets the Outlook event script read the decision.
        response.set_header("Access-Control-Allow-Origin", site);
        // Each Send action needs its own decision. Tell HTTP caches not to store it.
        response.set_header("Cache-Control", "no-store");

        // cpp-httplib reads URL-encoded form fields into params. Read one body field.
        const auto marker = request.get_param_value("marker");
        if (request.target.find('?') != std::string::npos || request.params.size() != 1 ||
            (marker != "present" && marker != "absent")) {
            response.status = 400;
            response.set_content("Expected marker=present or marker=absent in the form body.\n",
                                 "text/plain; charset=utf-8");
            std::cout << "Reject an invalid Outlook form body (HTTP 400).\n";
            return;
        }

        // HTTP 200 means the check ran. The JSON value tells Outlook whether to send.
        const bool allow = marker == "absent";
        response.set_content(allow ? "{\"allow\":true}\n" : "{\"allow\":false}\n", "application/json");
        std::cout << "Return HTTP 200. " << (allow ? "Allow send.\n" : "Block send.\n");
    });

    // Bind to IPv4 loopback so the server accepts connections only on this Mac.
    // macOS needs root to open this loopback port.
    std::cout << "Bind the HTTPS server to 127.0.0.1:81.\n";
    if (!server.bind_to_port("127.0.0.1", 81)) {
        std::cout << "Could not bind port 81. Use sudo and check that the port is free.\n";
        return EXIT_FAILURE;
    }

    // Give up root before accepting TLS connections.
    if (geteuid() == 0) {
        std::cout << "Switch to the nobody account.\n";
        const auto* account = getpwnam("nobody");
        if (!account || account->pw_uid == 0 ||
            setgroups(1, &account->pw_gid) != 0 || setgid(account->pw_gid) != 0 ||
            setuid(account->pw_uid) != 0) {
            std::cout << "Could not drop root privileges. Stop the server.\n";
            return EXIT_FAILURE;
        }
    }

    std::cout << "Ready for POST https://outlook-test.localhost:81/check\n";
    if (!server.listen_after_bind()) {
        std::cout << "The HTTPS listener failed.\n";
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
