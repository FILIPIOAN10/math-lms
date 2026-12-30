package ro.mathlms.e2e;

import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URI;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The way from the browser to the app, on a port of its own, that a test can cut: with it cut nothing answers, for the
 * page and for its service worker alike. (Chrome's own "offline" switch, set through Selenium, only holds the page back;
 * the service worker would still reach the server.) The bytes pass unread, both ways.
 */
class Connection implements AutoCloseable {

    private final URI app = URI.create(E2eBase.BASE_URL);
    private final Set<Socket> open = ConcurrentHashMap.newKeySet();
    private final int port;
    private volatile ServerSocket door;

    Connection() throws IOException {
        door = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
        port = door.getLocalPort();
        listen(door);
    }

    /** The app's address through this connection. */
    String url() {
        return "http://localhost:" + port;
    }

    void cut() throws IOException {
        door.close();
        for (Socket socket : open) {
            socket.close();
        }
        open.clear();
    }

    void restore() throws IOException {
        door = new ServerSocket(port, 50, InetAddress.getLoopbackAddress());
        listen(door);
    }

    @Override
    public void close() throws IOException {
        cut();
    }

    private void listen(ServerSocket at) {
        Thread.ofVirtual().start(() -> {
            while (!at.isClosed()) {
                try {
                    Socket browser = at.accept();
                    Socket server = new Socket(app.getHost(), app.getPort() == -1 ? 80 : app.getPort());
                    open.add(browser);
                    open.add(server);
                    pass(browser, server);
                    pass(server, browser);
                } catch (IOException e) {
                    // cut, or one request that could not be made: the browser sees it
                }
            }
        });
    }

    private void pass(Socket from, Socket to) {
        Thread.ofVirtual().start(() -> {
            try (from; to; InputStream in = from.getInputStream()) {
                in.transferTo(to.getOutputStream());
            } catch (IOException e) {
                // closed by either side
            } finally {
                open.remove(from);
                open.remove(to);
            }
        });
    }
}
