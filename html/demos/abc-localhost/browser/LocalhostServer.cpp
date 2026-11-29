// Local HTTPS server for the browser demo. It uses header-only cpp-httplib
// with OpenSSL. It listens on 127.0.0.1:80. GET / checks the local server.
// GET /reply returns a plain-text greeting to the hosted demo.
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
        std::cout << "Usage: BrowserServer CERT_PEM KEY_PEM\n";
        return EXIT_FAILURE;
    }

    // Load the certificate and private key for browser-test.localhost.
    // TLS uses these files to authenticate the server.
    std::cout << "Load the TLS certificate and key.\n";
    httplib::SSLServer server(argv[1], argv[2]);
    if (!server.is_valid()) {
        std::cout << "Could not load the certificate or key. Check the PEM files.\n";
        return EXIT_FAILURE;
    }

    // A direct browser visit checks the listener and TLS before the hosted request.
    server.Get("/", [](const httplib::Request&, httplib::Response& response) {
        response.set_header("Cache-Control", "no-store");
        response.set_content("hello", "text/plain; charset=utf-8");
        std::cout << "Return hello for GET / (HTTP 200).\n";
    });

    server.Get("/reply", [](const httplib::Request& request, httplib::Response& response) {
        // Origin identifies the site that sent the browser request.
        // Accept the hosted site and direct local checks with no Origin header.
        constexpr auto site = "https://i0532386223.me";
        const auto origin = request.get_header_value("Origin");
        if (!origin.empty() && origin != site) {
            response.status = 403;
            std::cout << "Reject GET /reply from another origin (HTTP 403).\n";
            return;
        }
        // The hosted page and this server have different origins.
        // This CORS header lets the hosted page's JavaScript read the reply.
        response.set_header("Access-Control-Allow-Origin", site);
        // Keep the reply out of HTTP caches so each click can show a live response.
        response.set_header("Cache-Control", "no-store");
        // Send the reply as plain UTF-8 text.
        response.set_content("Hello from the Browser HTTPS server.\n", "text/plain; charset=utf-8");
        std::cout << "Return the browser demo reply (HTTP 200).\n";
    });

    // Bind to IPv4 loopback so the server accepts connections only on this Mac.
    // macOS needs root to open this loopback port.
    std::cout << "Bind the HTTPS server to 127.0.0.1:80.\n";
    if (!server.bind_to_port("127.0.0.1", 80)) {
        std::cout << "Could not bind port 80. Use sudo and check that the port is free.\n";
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

    std::cout << "Ready at https://browser-test.localhost:80/ (GET / and GET /reply).\n";
    if (!server.listen_after_bind()) {
        std::cout << "The HTTPS listener failed.\n";
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
