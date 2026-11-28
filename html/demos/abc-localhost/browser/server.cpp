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

    // Load the certificate for browser-test.localhost and its private key.
    std::cout << "Load the TLS certificate and key.\n";
    httplib::SSLServer server(argv[1], argv[2]);
    if (!server.is_valid()) {
        std::cout << "Could not load the certificate or key. Check the PEM files.\n";
        return EXIT_FAILURE;
    }

    server.Get("/reply", [](const httplib::Request& request, httplib::Response& response) {
        // Accept the hosted page and direct local checks that have no Origin header.
        constexpr auto site = "https://i0532386223.me";
        const auto origin = request.get_header_value("Origin");
        if (!origin.empty() && origin != site) {
            response.status = 403;
            std::cout << "Reject GET /reply from another origin (HTTP 403).\n";
            return;
        }
        response.set_header("Access-Control-Allow-Origin", site);
        response.set_header("Cache-Control", "no-store");
        response.set_content("Hello from the Browser HTTPS server.\n", "text/plain; charset=utf-8");
        std::cout << "Return the browser demo reply (HTTP 200).\n";
    });

    // Open the privileged port on IPv4 loopback.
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

    std::cout << "Ready at https://browser-test.localhost:80/reply\n";
    if (!server.listen_after_bind()) {
        std::cout << "The HTTPS listener failed.\n";
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
