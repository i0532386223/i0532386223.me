#define CPPHTTPLIB_OPENSSL_SUPPORT
#include <httplib.h>

#include <cstdlib>
#include <iostream>

int main(int argc, char* argv[]) {
    std::cout << std::unitbuf;
    if (argc != 3) {
        std::cout << "Usage: BrowserServer CERT_PEM KEY_PEM\n";
        return EXIT_FAILURE;
    }

    // Load the certificate for abc.localhost and its private key.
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

    // Use IPv4 loopback so the server is reachable only on this Mac.
    std::cout << "Bind the HTTPS server to 127.0.0.1:8443.\n";
    if (!server.bind_to_port("127.0.0.1", 8443)) {
        std::cout << "Could not bind port 8443. Check whether another process uses it.\n";
        return EXIT_FAILURE;
    }
    std::cout << "Ready at https://abc.localhost:8443/reply\n";
    if (!server.listen_after_bind()) {
        std::cout << "The HTTPS listener failed.\n";
        return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
