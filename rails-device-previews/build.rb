require "action_mailer"
require "fileutils"

class ReceiptMailer < ActionMailer::Base
  self.view_paths = [File.expand_path("views", __dir__)]
  self.delivery_method = :test

  def receipt
    @customer, @order, @total = params.values_at(:customer, :order, :total)
    mail(from: "shop@example.com", to: "test@example.com", subject: "Order #{@order}") do |format|
      format.html
    end
  end
end

# Render the message without calling deliver_now or deliver_later.
message = ReceiptMailer.with(customer: "Alex & Sam", order: "1042", total: "$42.00").receipt.message
html = message.html_part || message
abort "Expected HTML" unless html.mime_type == "text/html"
directory = File.expand_path("out", __dir__)
FileUtils.mkdir_p(directory)
File.write(File.join(directory, "receipt.html"), html.body.decoded)
