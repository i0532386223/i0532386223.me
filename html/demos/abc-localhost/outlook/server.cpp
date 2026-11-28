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

    // The add-in sends two short form fields. Bound the amount of data read.
    server.set_payload_max_length(128);
    server.Post("/reply", [](const httplib::Request& request, httplib::Response& response) {
        std::cout << "Handle POST /reply. Check the request origin.\n";
        // The browser sets Origin from the hosted pane URL. Accept that origin
        // and local command-line checks without an Origin header.
        constexpr auto site = "https://i0532386223.me";
        const auto origin = request.get_header_value("Origin");
        if (!origin.empty() && origin != site) {
            response.status = 403;
            std::cout << "Reject POST /reply from another origin (HTTP 403).\n";
            return;
        }
        // The hosted pane and this server have different origins.
        // This CORS header lets JavaScript from the allowed origin read the reply.
        response.set_header("Access-Control-Allow-Origin", site);
        // Keep the reply out of HTTP caches so each pane launch shows a live response.
        response.set_header("Cache-Control", "no-store");

        // cpp-httplib reads URL-encoded form fields into params. Accept body fields only.
        const auto host = request.get_param_value("host");
        const auto platform = request.get_param_value("platform");
        if (request.target.find('?') != std::string::npos || request.params.size() != 2 ||
            host != "Outlook" || platform.empty()) {
            response.status = 400;
            response.set_content("Expected a form body with host=Outlook and a platform.\n",
                                 "text/plain; charset=utf-8");
            std::cout << "Reject an invalid Outlook form body (HTTP 400).\n";
            return;
        }

        // Send the reply as plain UTF-8 text.
        response.set_content("Received " + host + " on " + platform + ".\n", "text/plain; charset=utf-8");
        std::cout << "Return the received Outlook host and platform (HTTP 200).\n";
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

    std::cout << "Ready for POST https://outlook-test.localhost:81/reply\n";
    if (!server.listen_after_bind()) {
        std::cout << "The HTTPS listener failed.\n";
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
