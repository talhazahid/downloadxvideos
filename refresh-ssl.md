sudo nginx -t && sudo systemctl reload nginx

  This will:
  1. Test the Nginx configuration for syntax errors
  2. Reload Nginx to apply the new SSL certificate

  After running it, your site at https://savevideos.pk will be using the renewed certificate valid until 2026-01-07.


  
  3. After October 10, 22:42 UTC, run:
  sudo certbot certonly --webroot -w /home/ubuntu/Savevideospk -d savevideos.pk -d www.savevideos.pk --force-renewal
  sudo certbot renew --dry-run



  <script type="text/javascript">
    (function(c,l,a,r,i,t,y){
        c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
        t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
        y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
    })(window, document, "clarity", "script", "tnvvn6u9x4");
</script>