package ro.mathlms.e2e;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.extension.AfterTestExecutionCallback;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.openqa.selenium.By;
import org.openqa.selenium.OutputType;
import org.openqa.selenium.TakesScreenshot;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.chrome.ChromeOptions;
import org.openqa.selenium.interactions.PointerInput;
import org.openqa.selenium.interactions.Sequence;
import org.openqa.selenium.remote.RemoteWebDriver;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;

/**
 * Base for browser tests against an already-running stack (Postgres + Redis, backend :8080,
 * Vite :5173) seeded with the accounts from docs/testing/setup.md. Excluded from `./mvnw test`
 * by the "e2e" tag; run with: ./mvnw test -Dgroups=e2e -DexcludedGroups=
 */
@Tag("e2e")
abstract class E2eBase {

    static final String BASE_URL = System.getProperty("e2e.baseUrl", "http://localhost:5173");
    static final String API_URL = System.getProperty("e2e.apiUrl", "http://localhost:8080");
    static final String PASSWORD = "Admin123!"; // seed password from docs/testing/setup.md
    static final String ADMIN = "admin@mathlms.local";
    static final String ADMIN_2FA = "admin2fa@mathlms.local";
    static final String TEACHER = "profesor@mathlms.local";
    static final String STUDENT = "student.activ@mathlms.local";
    static final String STUDENT_NAME = "Ana Student";
    /** The second seed student (Clasa a 9-a in the B2 dataset): for flows that need two papers. */
    static final String STUDENT2 = "student.nou@mathlms.local";
    static final String STUDENT2_NAME = "Radu Nou";
    static final String PARENT = "parinte@mathlms.local";

    protected WebDriver driver;
    protected WebDriverWait wait;

    /** What the browser showed when a test failed: target/surefire-reports/screenshots, with the reports CI keeps. */
    @RegisterExtension
    final AfterTestExecutionCallback screenshotOnFailure = context -> {
        if (context.getExecutionException().isEmpty() || !(driver instanceof TakesScreenshot camera)) {
            return;
        }
        String test = context.getRequiredTestClass().getSimpleName() + "." + context.getRequiredTestMethod().getName();
        try {
            Path folder = Files.createDirectories(Path.of("target", "surefire-reports", "screenshots"));
            Files.write(folder.resolve(test + ".png"), camera.getScreenshotAs(OutputType.BYTES));
            System.out.println("Screenshot of the failure: " + folder.resolve(test + ".png") + " at " + driver.getCurrentUrl());
        } catch (Exception e) { // the test's own failure is the one to report
            System.out.println("No screenshot of " + test + ": " + e.getMessage());
        }
    };

    @BeforeEach
    void startBrowser() {
        driver = createBrowser();
        wait = new WebDriverWait(driver, Duration.ofSeconds(10));
    }

    @AfterEach
    void stopBrowser() {
        if (driver != null) {
            driver.quit();
        }
    }

    protected WebDriver createBrowser() {
        ChromeOptions options = new ChromeOptions();
        // Files the app hands over ("Descarcă notele") land in this run's own folder, without a dialog
        options.setExperimentalOption("prefs", java.util.Map.of(
                "download.default_directory", downloads().toAbsolutePath().toString(),
                "download.prompt_for_download", false));
        // -De2e.headless=false opens a visible Chrome so you can watch the test run
        if (!"false".equals(System.getProperty("e2e.headless"))) {
            options.addArguments("--headless=new");
        }
        options.addArguments("--window-size=1280,900");
        // No fade-ins: Selenium reads an element still at opacity 0 as empty text ("4 întrebări" on the leaderboard).
        // The app keeps every such animation behind this setting (index.css).
        options.addArguments("--force-prefers-reduced-motion");
        // The page's console, for PageCrawlE2eTest
        org.openqa.selenium.logging.LoggingPreferences console = new org.openqa.selenium.logging.LoggingPreferences();
        console.enable(org.openqa.selenium.logging.LogType.BROWSER, java.util.logging.Level.ALL);
        options.setCapability("goog:loggingPrefs", console);
        return new ChromeDriver(options);
    }

    private Path downloads;

    /** This test's download folder, made on first use. */
    protected Path downloads() {
        if (downloads == null) {
            try {
                downloads = Files.createTempDirectory("e2e-downloads");
            } catch (IOException e) {
                throw new IllegalStateException("No temp folder for downloads", e);
            }
            downloads.toFile().deleteOnExit();
        }
        return downloads;
    }

    /** The file the browser saved under this name, once it is complete. */
    protected Path downloaded(String fileName) {
        Path file = downloads().resolve(fileName);
        new WebDriverWait(driver, Duration.ofSeconds(15)).until(d -> Files.isRegularFile(file)
                && !Files.exists(downloads().resolve(fileName + ".crdownload")));
        file.toFile().deleteOnExit();
        return file;
    }

    /**
     * A phone's screen, 375 x 812, for the pages opened after this. Not the window's size: headless Chrome makes no
     * window narrower than 500 px, so a page too wide for a phone would still fit.
     */
    protected void usePhoneScreen() {
        ((ChromeDriver) driver).executeCdpCommand("Emulation.setDeviceMetricsOverride",
                java.util.Map.of("width", 375, "height", 812, "deviceScaleFactor", 1, "mobile", false));
    }

    /** A phone's screen that takes a finger: use it with {@link #tap}. */
    protected void useTouchPhone() {
        ((ChromeDriver) driver).executeCdpCommand("Emulation.setTouchEmulationEnabled", java.util.Map.of("enabled", true));
        usePhoneScreen();
    }

    /** A finger, not the mouse: some things (MathLive's keyboard) answer only to one. */
    protected void tap(WebElement element) {
        PointerInput finger = new PointerInput(PointerInput.Kind.TOUCH, "finger");
        ((RemoteWebDriver) driver).perform(List.of(new Sequence(finger, 0)
                .addAction(finger.createPointerMove(Duration.ZERO, PointerInput.Origin.fromElement(element), 0, 0))
                .addAction(finger.createPointerDown(PointerInput.MouseButton.LEFT.asArg()))
                .addAction(finger.createPointerUp(PointerInput.MouseButton.LEFT.asArg()))));
    }

    protected void open(String path) {
        driver.get(BASE_URL + path);
    }

    /** The teacher's tests with every row on the page: the list starts with 30, and the suite makes more than that. */
    protected void openTests() {
        open("/admin/quizzes");
        byTestId("quiz-row");
        By more = By.cssSelector("[data-testid='more-tests']");
        while (!driver.findElements(more).isEmpty()) {
            // by script: on a phone the fixed tab bar may cover the button
            ((org.openqa.selenium.JavascriptExecutor) driver).executeScript("arguments[0].click()", driver.findElement(more));
        }
    }

    /** Logs in through the real login form (email/password tab). Ends on the dashboard. */
    protected void login(String email, String password) {
        open("/login");
        wait.until(ExpectedConditions.elementToBeClickable(
                By.xpath("//*[@role='tab' and normalize-space()='Email și parolă']"))).click();
        driver.findElement(By.cssSelector("input[type=email]")).sendKeys(email);
        driver.findElement(By.cssSelector("input[type=password]")).sendKeys(password);
        driver.findElement(By.cssSelector("button[type=submit]")).click();
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/"));
    }

    /** Logs in waiting for the 2FA step. */
    protected void loginWithCode(String email, String password, String code) {
        open("/login");
        wait.until(ExpectedConditions.elementToBeClickable(
                By.xpath("//*[@role='tab' and normalize-space()='Email și parolă']"))).click();
        driver.findElement(By.cssSelector("input[type=email]")).sendKeys(email);
        driver.findElement(By.cssSelector("input[type=password]")).sendKeys(password);
        driver.findElement(By.cssSelector("button[type=submit]")).click();

        WebElement codeInput = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='two-factor-step'] input, input[name='code'], input[name='token']")));
        codeInput.sendKeys(code);
        driver.findElement(By.cssSelector("button[type=submit]")).click();
    }

    /**
     * Logs out through the dashboard button so the server revokes the session and clears BOTH cookies.
     * (deleteAllCookies() misses the path-scoped refresh cookie, and the SPA would silently log back in.)
     */
    protected void logout() {
        open("/");
        clickLogout();
        wait.until(ExpectedConditions.urlContains("/login"));
    }

    /**
     * Presses "Ieșire" wherever it is: on a computer-wide window it sits in the account menu at the bottom of the side
     * menu (opened first), on a tablet it is a button on the rail, on a phone it is on „Contul meu”. All carry data-testid="logout".
     */
    protected void clickLogout() {
        // The account menu sometimes misses a click made while the page is still settling (it renders, then the
        // shell re-renders around it): press it again until "Ieșire" shows, instead of failing on the first try.
        wait.until(d -> {
            WebElement logout = d.findElements(By.cssSelector("[data-testid='logout']")).stream()
                    .filter(WebElement::isDisplayed)
                    .findFirst()
                    .orElse(null);
            if (logout != null) {
                return logout;
            }
            d.findElements(By.cssSelector("[data-testid='account-menu']")).stream()
                    .filter(WebElement::isDisplayed)
                    .filter(menu -> !"true".equals(menu.getAttribute("aria-expanded")))
                    .findFirst()
                    .ifPresent(WebElement::click);
            // On a phone "Ieșire" is on „Contul meu”: open it and look again.
            d.findElements(By.cssSelector("header a[data-tour='account']")).stream()
                    .filter(WebElement::isDisplayed)
                    .findFirst()
                    .ifPresent(WebElement::click);
            return null;
        }).click();
    }

    protected WebElement byTestId(String testId) {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='" + testId + "']")));
    }

    protected void waitForText(String text) {
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.tagName("body"), text));
    }

    protected String bodyText() {
        return driver.findElement(By.tagName("body")).getText();
    }

    /** A button or link with exactly this visible text, once it can be clicked. */
    protected void clickText(String text) {
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//*[(self::button or self::a) and normalize-space()='" + text + "']"))).click();
    }

    /** A new student's first sign-in: the question about their age, "16 or older", their own agreement, then Acasă. */
    protected void loginAndAgree(String email, String password) {
        submitLogin(email, password);
        waitForText("Ai împlinit 16 ani?");
        clickLabel("Da, am 16 ani sau mai mult");
        clickText("Sunt de acord");
        waitForText("Așteptăm confirmarea profesorului");
        ApiSeeder admin = new ApiSeeder(API_URL);
        admin.login(ADMIN, PASSWORD);
        admin.confirmConsent(email);
        open("/");
        byTestId("welcome");
    }

    /** The radio button or tick whose sentence contains this text. */
    protected void clickLabel(String text) {
        wait.until(ExpectedConditions.elementToBeClickable(
                By.xpath("//label[contains(normalize-space(.), '" + text + "')]"))).click();
    }

    /** The ⋯ menu labelled "Mai multe acțiuni pentru {@code of}", then its item {@code item}. */
    protected void chooseFromMenu(String of, String item) {
        WebElement menu = wait.until(ExpectedConditions.elementToBeClickable(
                By.cssSelector("button[aria-label='Mai multe acțiuni pentru " + of + "']")));
        // Centred first: on a phone the fixed tab bar covers the bottom of the screen
        ((org.openqa.selenium.JavascriptExecutor) driver).executeScript("arguments[0].scrollIntoView({block: 'center'})", menu);
        menu.click();
        wait.until(ExpectedConditions.elementToBeClickable(
                By.xpath("//*[@role='menuitem' and normalize-space()='" + item + "']"))).click();
    }

    /** On Clase: "Deschide" on the class's card, to its own page (the tabs Elevi, Rezultate, Cărți, Rapoarte). */
    protected void openClass(String name) {
        WebElement open = wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//*[@data-testid='class-card'][.//p[normalize-space()='" + name + "']]//button[normalize-space()='Deschide']")));
        ((org.openqa.selenium.JavascriptExecutor) driver).executeScript("arguments[0].scrollIntoView({block: 'center'})", open);
        open.click();
        byTestId("class-students");
    }

    /** The bell of the visible menu (the phone's top bar has its own), once it counts something unread. */
    protected void openBell() {
        WebElement bell = wait.until(d -> d.findElements(By.cssSelector("[data-testid='notification-bell']")).stream()
                .filter(WebElement::isDisplayed)
                .filter(b -> String.valueOf(b.getDomAttribute("aria-label")).startsWith("Notificări, "))
                .findFirst()
                .orElse(null));
        bell.click();
    }

    /** A notice in the open bell, by its title. */
    protected WebElement notice(String title) {
        return wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//*[@role='menuitem'][contains(normalize-space(.), '" + title + "')]")));
    }

    // --- accounts and emails (the flows that need Mailpit) ---

    /** A fresh address for one run, never seen by the app or the inbox before. */
    static String freshEmail(String tag) {
        return "e2e." + tag + "." + System.nanoTime() + "@mathlms.test";
    }

    /** Skips the test when Mailpit is not running: a flow that needs an email cannot run without it. */
    static void assumeMailpit() {
        Assumptions.assumeTrue(Mailbox.isUp(),
                "Mailpit nu rulează: docker compose --profile e2e up -d mailpit (docs/testing/e2e.md)");
    }

    /** What comes after the host in a link from an email or the app, to open against the stack under test. */
    static String pathOf(String url) {
        URI uri = URI.create(url);
        return uri.getRawPath() + (uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery())
                + (uri.getRawFragment() == null ? "" : "#" + uri.getRawFragment());
    }

    /** The input labelled {@code label}, for forms whose fields have no test id. */
    protected WebElement field(String label) {
        WebElement tag = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.xpath("//label[normalize-space()='" + label + "']")));
        return driver.findElement(By.id(tag.getAttribute("for")));
    }

    /** Sends the login form without waiting for Acasă: for accounts that land elsewhere (waiting, refused). */
    protected void submitLogin(String email, String password) {
        open("/login");
        wait.until(ExpectedConditions.elementToBeClickable(
                By.xpath("//*[@role='tab' and normalize-space()='Email și parolă']"))).click();
        driver.findElement(By.cssSelector("input[type=email]")).sendKeys(email);
        driver.findElement(By.cssSelector("input[type=password]")).sendKeys(password);
        driver.findElement(By.cssSelector("button[type=submit]")).click();
    }

    /** Fills the sign-up form an invite link opened and sends it. */
    protected void fillSignUp(String fullName, String email, String password, String confirm) {
        WebElement name = wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("fullName")));
        name.clear();
        name.sendKeys(fullName);
        for (String[] input : new String[][] {{"email", email}, {"password", password}, {"confirm", confirm}}) {
            WebElement element = driver.findElement(By.id(input[0]));
            element.clear();
            element.sendKeys(input[1]);
        }
        clickText("Creează contul");
    }

    /**
     * An active, confirmed student, made over the API the way a newcomer makes one: an E2E class, its invite link,
     * the sign-up, the link from the confirmation email and a parent's agreement on paper. Returns the class id.
     */
    protected long newStudent(String fullName, String email, String password) {
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + System.nanoTime());
        newClassmate(classId, fullName, email, password);
        return classId;
    }

    /** Another student of the class, like {@link #newStudent}. */
    protected void newClassmate(long classId, String fullName, String email, String password) {
        signUpToClass(classId, fullName, email, password);
        signedIn(ADMIN, PASSWORD).agreeOnPaper(email);
    }

    /** The same before anybody agreed to the account: signing in leads to /acord and to nothing else. */
    protected void signUpToClass(long classId, String fullName, String email, String password) {
        new ApiSeeder(API_URL).signUp(signedIn(ADMIN, PASSWORD).classInvite(classId, 1), fullName, email, password);
        new ApiSeeder(API_URL).confirmEmail(Mailbox.linkTo(email, "/verify-email"));
    }

    /**
     * A new teacher (invite, sign-up, confirmation, approval) who is given the class and is past the welcome tour.
     * Returns their email.
     */
    protected String newTeacher(long classId, String fullName, String password) {
        String email = newTeacherAccount(fullName, password);
        signedIn(ADMIN, PASSWORD).giveClassTo(classId, email);
        return email;
    }

    /**
     * A teacher account of its own (invite, sign-up, confirmation from Mailpit, approval), past the welcome tour and
     * with no class. For a test that changes the account itself, so no run depends on what an earlier one left.
     */
    protected String newTeacherAccount(String fullName, String password) {
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        String email = freshEmail("prof");
        new ApiSeeder(API_URL).signUp(admin.teacherInvite(), fullName, email, password);
        new ApiSeeder(API_URL).confirmEmail(Mailbox.linkTo(email, "/verify-email"));
        admin.approve(email, "TEACHER");
        signedIn(email, password).finishTour();
        return email;
    }

    /** The child's parent, signed up through „Invită părintele” and confirmed from the email: linked to the child. */
    protected void newParent(String childEmail, String fullName, String email, String password) {
        new ApiSeeder(API_URL).signUp(signedIn(ADMIN, PASSWORD).parentInvite(childEmail), fullName, email, password);
        new ApiSeeder(API_URL).confirmEmail(Mailbox.linkTo(email, "/verify-email"));
    }

    /** An API client signed in as this user. */
    protected static ApiSeeder signedIn(String email, String password) {
        ApiSeeder client = new ApiSeeder(API_URL);
        client.login(email, password);
        return client;
    }

    /** A small generated PNG (a photographed solution, a figure) - no binary file in the repo. */
    static Path samplePng() throws IOException {
        BufferedImage image = new BufferedImage(300, 200, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 300, 200);
        g.setColor(Color.BLACK);
        g.drawLine(20, 60, 280, 60);
        g.drawLine(20, 100, 200, 100);
        g.drawLine(20, 140, 120, 140);
        for (int x = 20; x < 280; x += 20) { // strokes in every direction: the photo check takes it for clear writing
            g.drawLine(x, 60, x + 10, 40);
            g.drawLine(x + 10, 40, x + 10, 60);
        }
        g.dispose();
        Path file = Files.createTempFile("e2e", ".png");
        ImageIO.write(image, "png", file.toFile());
        file.toFile().deleteOnExit();
        return file;
    }
}