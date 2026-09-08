const puppeteer = require('puppeteer');
(async () => {
    try {
        const browser = await puppeteer.launch({ headless: 'new' });
        const page = await browser.newPage();
        
        page.on('console', msg => console.log('PAGE LOG:', msg.text()));
        
        await page.goto('http://localhost:5173');
        await new Promise(r => setTimeout(r, 2000));
        
        const elements = await page.$$('.tool-card');
        for (let el of elements) {
            const text = await page.evaluate(e => e.innerText, el);
            if (text.includes('Edit PDF')) {
                await el.click();
                break;
            }
        }
        
        await new Promise(r => setTimeout(r, 1000));
        
        const fileInput = await page.$('input[type=file]');
        if (fileInput) {
            await fileInput.uploadFile('../Online PDF Tools Platform.pdf');
        } else {
            console.log('FILE INPUT NOT FOUND');
        }
        
        await new Promise(r => setTimeout(r, 5000));
        await browser.close();
    } catch (e) {
        console.error(e);
    }
})();
